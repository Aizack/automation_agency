import { pool } from './postgres';
import { GoogleGenAI } from '@google/genai';
import { withTimeout } from '../utils/withTimeout';

const EMBEDDING_MODEL = 'gemini-embedding-001';
const EMBEDDING_TIMEOUT_MS = 4000;

export class VectorDatabase {

    private static getAIClient(): GoogleGenAI {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey || apiKey === "API_KEY_MISSING") {
            throw new Error("GEMINI_API_KEY no configurada. Por favor, añádela a tu archivo .env.");
        }
        return new GoogleGenAI({ apiKey });
    }

    /**
     * Genera el vector numérico (embedding) con gemini-embedding-001 respetando la dimensión de la columna destino:
     * - `3072` para `vector_store.embedding`
     * - `768` para `semantic_cache.query_embedding`
     */
    static async getEmbedding(text: string, targetDimensions: 768 | 3072 = 3072): Promise<number[]> {
        try {
            const ai = this.getAIClient();
            const request: any = {
                model: EMBEDDING_MODEL,
                contents: text,
            };
            if (targetDimensions !== 3072) {
                request.config = { outputDimensionality: targetDimensions };
            }

            const result: any = await withTimeout(
                ai.models.embedContent(request),
                EMBEDDING_TIMEOUT_MS,
                'Gemini embedContent'
            );

            const values = result.embedding?.values || result.embeddings?.[0]?.values;
            if (!values || !Array.isArray(values) || values.length === 0) {
                throw new Error("No se obtuvieron valores de embedding.");
            }
            return values;
        } catch (error: any) {
            console.warn(`[Vector DB] Notificación RAG (${targetDimensions}d):`, error?.message || 'Búsqueda vectorial no disponible en esta llamada.');
            return [];
        }
    }

    /**
     * Guarda los fragmentos de texto (chunks) indexando sus vectores correspondientes.
     * Borra los registros anteriores del cliente para evitar duplicidades al re-sincronizar.
     */
    static async storeDocumentVectors(clientId: string, documents: string[]): Promise<void> {
        console.log(`[Vector DB] Iniciando guardado de vectores en PostgreSQL para cliente: ${clientId}...`);

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            // 1. Eliminar vectores antiguos de este cliente para evitar mezcla de información
            await client.query('DELETE FROM vector_store WHERE client_id = $1', [clientId]);
            console.log(`[Vector DB] Registros vectoriales previos limpiados para ${clientId}.`);

            // 2. Generar vectores concurrentemente por lotes controlados (lotes de 5 para respetar límites de API)
            const BATCH_SIZE = 5;
            const items: { doc: string; vectorStr: string }[] = [];

            for (let i = 0; i < documents.length; i += BATCH_SIZE) {
                const batch = documents.slice(i, i + BATCH_SIZE);
                const embeddings = await Promise.all(batch.map(doc => this.getEmbedding(doc)));
                batch.forEach((doc, idx) => {
                    const emb = embeddings[idx];
                    if (emb && emb.length > 0) {
                        items.push({
                            doc,
                            vectorStr: `[${emb.join(',')}]`
                        });
                    }
                });
            }

            // 3. Inserción masiva en PostgreSQL en lugar de consultas individuales
            if (items.length > 0) {
                const CHUNK_INSERT_SIZE = 50;
                for (let i = 0; i < items.length; i += CHUNK_INSERT_SIZE) {
                    const chunk = items.slice(i, i + CHUNK_INSERT_SIZE);
                    const values: any[] = [];
                    const rowParams: string[] = [];
                    let pIdx = 1;

                    chunk.forEach(item => {
                        rowParams.push(`($${pIdx}, $${pIdx + 1}, $${pIdx + 2}::vector)`);
                        values.push(clientId, item.doc, item.vectorStr);
                        pIdx += 3;
                    });

                    const insertSql = `INSERT INTO vector_store (client_id, content, embedding) VALUES ${rowParams.join(', ')}`;
                    await client.query(insertSql, values);
                }
            }

            await client.query('COMMIT');
            console.log(`[Vector DB] ✅ Sincronización finalizada con éxito. ${items.length} chunks almacenados en lote.`);
        } catch (error) {
            await client.query('ROLLBACK');
            console.error(`[Vector DB] ❌ Error en la transacción de guardado de vectores:`, error);
            throw error;
        } finally {
            client.release();
        }
    }

    /**
     * Realiza una búsqueda semántica de similitud de coseno para encontrar
     * los 3 fragmentos de texto más relevantes asociados a un cliente específico.
     */
    static async searchRelevantContext(clientId: string, userQuery: string): Promise<string> {
        console.log(`[Vector DB] Búsqueda semántica RAG para: "${userQuery}" (Cliente: ${clientId})...`);

        try {
            if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === "API_KEY_MISSING") {
                console.warn("[Vector DB] GEMINI_API_KEY no configurada. Saltando consulta vectorial.");
                return "";
            }

            // 0. Cortocircuito SQL (<2ms) si este tenant no tiene documentos vectorizados
            const hasVectors = await pool.query(
                `SELECT EXISTS(SELECT 1 FROM vector_store WHERE client_id = $1) AS ok`,
                [clientId]
            );
            if (!hasVectors.rows[0]?.ok) {
                return "";
            }

            // 1. Vectorizar la consulta del usuario (3072 dims para vector_store)
            const queryEmbedding = await this.getEmbedding(userQuery, 3072);
            if (!queryEmbedding || queryEmbedding.length === 0) {
                console.log("[Vector DB] No se pudo generar embedding para la consulta.");
                return "";
            }
            const vectorStr = `[${queryEmbedding.join(',')}]`;

            // 2. Buscar en PostgreSQL ordenando por distancia de coseno (<=>)
            const res = await pool.query(
                `SELECT content FROM vector_store
                 WHERE client_id = $1
                 ORDER BY embedding <=> $2::vector
                 LIMIT 3`,
                [clientId, vectorStr]
            );

            if (res.rows.length === 0) {
                console.log("[Vector DB] No se encontró contexto relevante en la base de datos.");
                return "";
            }

            // Unir los fragmentos relevantes encontrados
            const context = res.rows.map(row => row.content).join("\n\n");
            console.log(`[Vector DB] Contexto RAG recuperado (${res.rows.length} fragmentos).`);
            return context;
        } catch (error) {
            console.error(`[Vector DB] ❌ Error en la búsqueda semántica:`, error);
            return "";
        }
    }

    /**
     * Busca en la caché semántica si existe una respuesta previa guardada
     * para una consulta con alta similitud de coseno (>= 94%).
     * Si coincide, permite responder a costo 0 de tokens de LLM.
     */
    static async searchSemanticCache(clientId: string, userQuery: string): Promise<string | null> {
        try {
            if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === "API_KEY_MISSING") {
                return null;
            }

            // Cortocircuito SQL (<2ms) si no hay caché previa para evitar llamadas innecesarias de embedding
            const hasCache = await pool.query(
                `SELECT EXISTS(SELECT 1 FROM semantic_cache WHERE client_id = $1) AS ok`,
                [clientId]
            );
            if (!hasCache.rows[0]?.ok) {
                return null;
            }

            const queryEmbedding = await this.getEmbedding(userQuery, 768);
            if (!queryEmbedding || queryEmbedding.length === 0) {
                return null;
            }

            const vectorStr = `[${queryEmbedding.join(',')}]`;

            // Buscamos similitud coseno >= 0.94 (distancia <= 0.06)
            const res = await pool.query(
                `SELECT id, response_text, (1 - (query_embedding <=> $2::vector)) AS similarity
                 FROM semantic_cache
                 WHERE client_id = $1
                   AND (1 - (query_embedding <=> $2::vector)) >= 0.94
                 ORDER BY similarity DESC
                 LIMIT 1`,
                [clientId, vectorStr]
            );

            if (res.rows.length > 0 && res.rows[0].response_text) {
                const match = res.rows[0];
                console.log(`[Semantic Cache] ⚡ Cache HIT! (Similitud: ${(match.similarity * 100).toFixed(1)}%) para "${userQuery}"`);
                
                // Actualizar contador de aciertos en background
                pool.query(
                    `UPDATE semantic_cache SET hit_count = hit_count + 1, updated_at = NOW() WHERE id = $1`,
                    [match.id]
                ).catch(() => {});

                return match.response_text;
            }

            return null;
        } catch (error) {
            console.warn(`[Semantic Cache] Advertencia al consultar caché:`, error);
            return null;
        }
    }

    /**
     * Guarda una respuesta en la caché semántica si es una consulta informativa general.
     */
    static async storeSemanticCache(clientId: string, userQuery: string, responseText: string): Promise<void> {
        try {
            if (!responseText || responseText.length < 20 || responseText.length > 2000) return;
            if (!userQuery || userQuery.length < 5 || userQuery.length > 200) return;

            // No cachear si la respuesta contiene datos transaccionales específicos
            // (números de factura FV-, citas agendadas dinámicas o números de teléfono de clientes)
            if (/FV-\d+|cita agendada|comprobante|recibo de pago|\b\d{10}\b/i.test(responseText)) {
                return;
            }

            const queryEmbedding = await this.getEmbedding(userQuery, 768);
            if (!queryEmbedding || queryEmbedding.length === 0) return;

            const vectorStr = `[${queryEmbedding.join(',')}]`;

            await pool.query(
                `INSERT INTO semantic_cache (client_id, query_text, query_embedding, response_text)
                 VALUES ($1, $2, $3::vector, $4)`,
                [clientId, userQuery.trim(), vectorStr, responseText.trim()]
            );

            console.log(`[Semantic Cache] 💾 Respuesta indexada en caché para "${userQuery}"`);
        } catch (error) {
            console.warn(`[Semantic Cache] Error al guardar en caché:`, error);
        }
    }
}