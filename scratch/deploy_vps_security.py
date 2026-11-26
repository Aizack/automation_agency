import paramiko
import sys

# Ensure UTF-8 output on Windows
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

VPS_IP = '209.145.50.230'
VPS_USER = 'root'
VPS_PASS = 'Kadabrocol0726++'

def run_deploy():
    print(f"Connecting to VPS ({VPS_IP}) via SSH...")
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(VPS_IP, username=VPS_USER, password=VPS_PASS, timeout=20)

    commands = [
        "cd /app/agency-bot && git fetch origin && git checkout Cambios-Jules && git pull origin Cambios-Jules",
        "cd /app/agency-bot/dashboard && npm run build",
        "pm2 restart agency-bot",
        "pm2 status"
    ]

    for cmd in commands:
        print(f"\n>>> Running: {cmd}")
        stdin, stdout, stderr = client.exec_command(cmd, get_pty=True)
        out = stdout.read().decode('utf-8', errors='ignore')
        print(out)

    client.close()
    print("\n[+] VPS Deployment completed successfully!")

if __name__ == '__main__':
    run_deploy()
