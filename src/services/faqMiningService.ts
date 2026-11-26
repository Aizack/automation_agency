import { pool } from '../database/postgres';
import { VectorDatabase } from '../database/vectorDb';

export interface ClientFaqTemplate {
  id: string;
  clientId: string;
  intentTitle: string;
  sampleQuestions: string[];
  responseText: string;
  keywords: string[];
  hitCount: number;
  estimatedSavingsUsd: number;
  frequencyDetected: number;
  isActive: boolean;
  isAutoPromoted: boolean;
  createdAt: string;
  updatedAt: string;
}

export class FaqMiningService {
  /**
   * Busca si una consulta del usuario coincide con una plantilla recurrente aprobada
   * para este tenant específico (client_id). Costo de tokens: $0.
   */
  static async matchFaqTemplate(
    clientId: string, 
    userQuery: string
  ): Promise<{ matched: boolean; intent?: string; response?: string; templateId?: string } | null> {
    try {
      if (!userQuery || userQuery.trim().length < 4 || userQuery.trim().length > 300) {
        return null;
      }

      const cleanQuery = userQuery.trim().toLowerCase();

      // 1. Coincidencia rápida por Keywords / Frases clave del tenant
      const keywordRes = await pool.query(
        `SELECT id, intent_title, response_text, sample_questions, keywords
         FROM client_faq_templates
         WHERE client_id = $1 
           AND is_active = true
         ORDER BY hit_count DESC`,
        [clientId]
      );

      for (const row of keywordRes.rows) {
        const keywords: string[] = row.keywords || [];
        const sampleQuestions: string[] = Array.isArray(row.sample_questions) ? row.sample_questions : [];

        // Match exacto o inclusión de frases de ejemplo
        const matchesSample = sampleQuestions.some(sample => 
          cleanQuery === sample.toLowerCase().trim() ||
          (cleanQuery.length > 10 && sample.toLowerCase().trim().includes(cleanQuery)) ||
          (sample.length > 10 && cleanQuery.includes(sample.toLowerCase().trim()))
        );

        // Match si contiene al menos 2 keywords relevantes
        const matchedKeywordsCount = keywords.filter(kw => cleanQuery.includes(kw.toLowerCase().trim())).length;
        const matchesKeywords = keywords.length > 0 && (
          (keywords.length <= 2 && matchedKeywordsCount >= 1) ||
          (keywords.length > 2 && matchedKeywordsCount >= 2)
        );

        if (matchesSample || matchesKeywords) {
          // Registrar acierto de plantilla y ahorro estimado (~$0.000180 USD por interacción de LLM ahorrada)
          pool.query(
            `UPDATE client_faq_templates 
             SET hit_count = hit_count + 1, 
                 estimated_savings_usd = estimated_savings_usd + 0.000180,
                 updated_at = NOW() 
             WHERE id = $1`,
            [row.id]
          ).catch(() => {});

          return {
            matched: true,
            intent: row.intent_title,
            response: row.response_text,
            templateId: row.id
          };
        }
      }

      // 2. Coincidencia Semántica Vectorial (Embedding Similitud >= 91%)
      const queryEmbedding = await VectorDatabase.getEmbedding(userQuery);
      if (queryEmbedding && queryEmbedding.length > 0) {
        const vectorStr = `[${queryEmbedding.join(',')}]`;
        const vectorRes = await pool.query(
          `SELECT id, intent_title, response_text, (1 - (embedding <=> $2::vector)) AS similarity
           FROM client_faq_templates
           WHERE client_id = $1 
             AND is_active = true 
             AND embedding IS NOT NULL
             AND (1 - (embedding <=> $2::vector)) >= 0.91
           ORDER BY similarity DESC
           LIMIT 1`,
          [clientId, vectorStr]
        );

        if (vectorRes.rows.length > 0) {
          const match = vectorRes.rows[0];
          pool.query(
            `UPDATE client_faq_templates 
             SET hit_count = hit_count + 1, 
                 estimated_savings_usd = estimated_savings_usd + 0.000180,
                 updated_at = NOW() 
             WHERE id = $1`,
            [match.id]
          ).catch(() => {});

          return {
            matched: true,
            intent: match.intent_title,
            response: match.response_text,
            templateId: match.id
          };
        }
      }

      return null;
    } catch (err: any) {
      console.warn(`[FaqMiningService] Error buscando plantilla para ${clientId}:`, err.message);
      return null;
    }
  }

  /**
   * Analiza el historial de interacciones de un cliente y descubre preguntas repetitivas
   * para convertirlas en plantillas reutilizables a costo $0.
   */
  static async mineTemplatesFromInteractions(clientId: string): Promise<{ createdCount: number; updatedCount: number }> {
    try {
      console.log(`[FaqMiningService] 🔍 Iniciando análisis de interacciones para el tenant: ${clientId}...`);

      // Obtenemos interacciones válidas con respuesta comercial estructurada
      const res = await pool.query(
        `SELECT id, message_text, response_text
         FROM interactions
         WHERE client_id = $1
           AND LENGTH(message_text) BETWEEN 6 AND 200
           AND LENGTH(response_text) BETWEEN 25 AND 1200
           AND tokens_output > 0
         ORDER BY timestamp DESC
         LIMIT 250`,
        [clientId]
      );

      if (res.rows.length < 2) {
        return { createdCount: 0, updatedCount: 0 };
      }

      // Agrupador simple de preguntas por normalización de palabras clave
      const clusters: Map<string, { samples: string[]; responses: string[]; keywords: string[] }> = new Map();

      for (const row of res.rows) {
        const msg = row.message_text.trim();
        const normalized = msg.toLowerCase()
          .replace(/[?¿!¡.,;:()]/g, '')
          .replace(/\b(de|la|el|los|las|un|una|unos|unas|y|o|en|para|por|con|que|me|se|al|del)\b/g, '')
          .replace(/\s+/g, ' ')
          .trim();

        // Extraer palabras clave de más de 3 letras
        const words = normalized.split(' ').filter((w: string) => w.length > 3);
        if (words.length === 0) continue;

        // Clave del cluster: las 2 o 3 palabras más distintivas ordenadas
        const clusterKey = words.slice(0, 3).sort().join('_');

        if (!clusters.has(clusterKey)) {
          clusters.set(clusterKey, { samples: [], responses: [], keywords: words });
        }

        const cluster = clusters.get(clusterKey)!;
        if (!cluster.samples.includes(msg)) {
          cluster.samples.push(msg);
        }
        if (!cluster.responses.includes(row.response_text)) {
          cluster.responses.push(row.response_text);
        }
      }

      let createdCount = 0;
      let updatedCount = 0;

      for (const [key, data] of clusters.entries()) {
        // Solo promovemos si hay al menos 2 preguntas que coinciden en la misma intención
        if (data.samples.length >= 2) {
          const canonicalQuestion = data.samples[0];
          // Elegimos la respuesta más completa (longitud promedio o más informativa)
          const canonicalResponse = data.responses.sort((a, b) => b.length - a.length)[0];
          const intentTitle = canonicalQuestion.length > 60 ? `${canonicalQuestion.substring(0, 57)}...` : canonicalQuestion;

          // Generar embedding vectorial para la plantilla
          let embeddingStr: string | null = null;
          try {
            const emb = await VectorDatabase.getEmbedding(canonicalQuestion);
            if (emb && emb.length > 0) {
              embeddingStr = `[${emb.join(',')}]`;
            }
          } catch {}

          // Upsert en la base de datos anclado estrictamente a este client_id
          const checkRes = await pool.query(
            `SELECT id, frequency_detected, sample_questions 
             FROM client_faq_templates 
             WHERE client_id = $1 AND intent_title = $2 
             LIMIT 1`,
            [clientId, intentTitle]
          );

          if (checkRes.rows.length > 0) {
            const existing = checkRes.rows[0];
            const mergedSamples = Array.from(new Set([...(existing.sample_questions || []), ...data.samples]));
            await pool.query(
              `UPDATE client_faq_templates
               SET sample_questions = $1,
                   frequency_detected = frequency_detected + $2,
                   updated_at = NOW()
               WHERE id = $3`,
              [JSON.stringify(mergedSamples), data.samples.length, existing.id]
            );
            updatedCount++;
          } else {
            await pool.query(
              `INSERT INTO client_faq_templates 
               (client_id, intent_title, sample_questions, response_text, embedding, keywords, frequency_detected, is_auto_promoted)
               VALUES ($1, $2, $3, $4, ${embeddingStr ? '$5::vector' : 'NULL'}, $6, $7, true)`,
              embeddingStr 
                ? [clientId, intentTitle, JSON.stringify(data.samples), canonicalResponse, embeddingStr, data.keywords, data.samples.length]
                : [clientId, intentTitle, JSON.stringify(data.samples), canonicalResponse, data.keywords, data.samples.length]
            );
            createdCount++;
          }
        }
      }

      console.log(`[FaqMiningService] ✅ Minería para ${clientId} completada: ${createdCount} creadas, ${updatedCount} actualizadas.`);
      return { createdCount, updatedCount };
    } catch (err: any) {
      console.error(`[FaqMiningService] Error en minería para ${clientId}:`, err.message);
      return { createdCount: 0, updatedCount: 0 };
    }
  }

  /**
   * Obtiene todas las plantillas registradas para un cliente específico.
   */
  static async getTemplatesByClient(clientId: string): Promise<ClientFaqTemplate[]> {
    const res = await pool.query(
      `SELECT * FROM client_faq_templates WHERE client_id = $1 ORDER BY hit_count DESC, created_at DESC`,
      [clientId]
    );

    return res.rows.map(row => ({
      id: row.id,
      clientId: row.client_id,
      intentTitle: row.intent_title,
      sampleQuestions: row.sample_questions || [],
      responseText: row.response_text,
      keywords: row.keywords || [],
      hitCount: row.hit_count,
      estimatedSavingsUsd: Number(row.estimated_savings_usd || 0),
      frequencyDetected: row.frequency_detected,
      isActive: row.is_active,
      isAutoPromoted: row.is_auto_promoted,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));
  }

  /**
   * Actualiza el estado o contenido de una plantilla de un cliente.
   */
  static async updateTemplate(
    clientId: string, 
    templateId: string, 
    updates: { responseText?: string; isActive?: boolean; intentTitle?: string }
  ): Promise<boolean> {
    const fields: string[] = [];
    const values: any[] = [clientId, templateId];

    if (updates.responseText !== undefined) {
      values.push(updates.responseText);
      fields.push(`response_text = $${values.length}`);
    }
    if (updates.isActive !== undefined) {
      values.push(updates.isActive);
      fields.push(`is_active = $${values.length}`);
    }
    if (updates.intentTitle !== undefined) {
      values.push(updates.intentTitle);
      fields.push(`intent_title = $${values.length}`);
    }

    if (fields.length === 0) return false;

    fields.push(`updated_at = NOW()`);

    const query = `UPDATE client_faq_templates SET ${fields.join(', ')} WHERE client_id = $1 AND id = $2`;
    const res = await pool.query(query, values);
    return (res.rowCount ?? 0) > 0;
  }

  /**
   * Elimina una plantilla garantizando aislamiento de tenant.
   */
  static async deleteTemplate(clientId: string, templateId: string): Promise<boolean> {
    const res = await pool.query(
      `DELETE FROM client_faq_templates WHERE client_id = $1 AND id = $2`,
      [clientId, templateId]
    );
    return (res.rowCount ?? 0) > 0;
  }
}
