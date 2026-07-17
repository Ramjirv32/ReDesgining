import os
import subprocess
import sys

def main():
    env_path = "/home/ramji/Desktop/FinalTickpinDesgin/postgresbackend/.env"
    if not os.path.exists(env_path):
        print(f"Error: env file not found at {env_path}")
        sys.exit(1)

    env_vars = {}
    with open(env_path, 'r') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            if '=' not in line:
                continue
            key, val = line.split('=', 1)
            key = key.strip()
            val = val.strip()
            # strip matching outer quotes
            if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                val = val[1:-1]
            env_vars[key] = val

    # Verify key required vars
    print(f"Loaded {len(env_vars)} variables from {env_path}")

    # Build set-env-vars arguments
    env_args = []
    for k, v in env_vars.items():
        env_args.append(f"{k}={v}")

    # Call az containerapp update
    cmd = [
        "az", "containerapp", "update",
        "--name", "ticpin-backend",
        "--resource-group", "Ticpin",
        "--image", "docker.io/kprcloud0/ticpin-backend:latest",
        "--set-env-vars"
    ] + env_args

    print("Running Azure CLI update command...")
    # Using subprocess.run with arguments list avoids shell injection/escaping issues
    process = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    
    # Read output in real-time
    while True:
        output = process.stdout.readline()
        if output == '' and process.poll() is not None:
            break
        if output:
            print(output.strip())
            
    rc = process.poll()
    if rc == 0:
        print("✅ Container app updated and deployed successfully with latest env!")
    else:
        err = process.stderr.read()
        print(f"❌ Failed to update container app (Exit code: {rc})")
        print("Error details:")
        print(err)
        sys.exit(rc)

if __name__ == "__main__":
    main()
