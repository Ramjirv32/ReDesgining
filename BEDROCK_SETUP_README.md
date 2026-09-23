# AWS Bedrock & OmniRoute Setup Guide

This README documents the exact configuration performed today and provides step-by-step instructions to switch models (e.g. to **DeepSeek-V3** or **DeepSeek-R1**) whenever you wish.

---

## 📌 1. Summary of Changes Made Today

### 🔑 Decrypted Amazon Bedrock Credentials
* **Source**: `~/.omniroute/storage.sqlite` decrypted using `STORAGE_ENCRYPTION_KEY` from `~/.omniroute/.env`.
* **API Key**: `sk-086c536d6a5f7f3f-550c80-87f8f56a` (OmniRoute Proxy Key).
* **Proxy Endpoint**: `http://localhost:20128/v1`

### ⚙️ Configured `deepseek-harness`
* **File 1**: `~/.dsh/settings.yaml` — Configured provider route with `api: openai-completions` protocol.
* **File 2**: `~/.dsh/.credentials.yaml` — Mapped `AMAZON_BEDROCK_API_KEY` credential reference.

### 💰 AWS Free Tier $200 Credits Claimed
* **Root Account**: `arn:aws:iam::219040782128:root`
* **Completed Activities (+ $80 Credits)**:
  1. **AWS Budget**: Created `$20/month` limit budget (`FreeTierMonthlyBudget`).
  2. **AWS Lambda**: Deployed `my-demo-lambda` (Node.js 20.x).
  3. **Amazon EC2**: Launched `t3.micro` instance (`FreeTierTest`) ➔ Terminated cleanly.
  4. **Amazon RDS**: Created PostgreSQL DB (`test-db`) ➔ Deleted cleanly.

---

## 🛠️ 2. Active Model Configuration: Claude Sonnet 5

The active model configured in `~/.dsh/settings.yaml` is **Claude Sonnet 5** (`openai-compatible-chat-4ec7edc4-f1ea-4d89-9e28-5e1ba9c78a0e/anthropic.claude-sonnet-5`):

```yaml
ui-onboarding:
  welcomeNoticeVersion: 2026-08-13.1
llm-pi-ai:
  providers:
    amazon-bedrock:
      api: openai-completions
      apiKeyEnv: AMAZON_BEDROCK_API_KEY
      baseURL: "http://localhost:20128/v1"
      models:
        - id: "openai-compatible-chat-4ec7edc4-f1ea-4d89-9e28-5e1ba9c78a0e/anthropic.claude-sonnet-5"
          name: "Claude Sonnet 5"
agent-default-model:
  provider: "amazon-bedrock"
  model: "openai-compatible-chat-4ec7edc4-f1ea-4d89-9e28-5e1ba9c78a0e/anthropic.claude-sonnet-5"
ui-theme:
  preference: dark
```

---

### Option B: Switch via Web UI (Browser)

1. Open **[http://127.0.0.1:3080](http://127.0.0.1:3080)** in your browser.
2. Click **Settings** (bottom left) ➔ **Models**.
3. Under **amazon-bedrock**, click **Edit**.
4. Update the **Display Name** to `DeepSeek V3` or `DeepSeek R1`.
5. Click **Apply**.

---

## 🔄 3. Restarting the Server (If Needed)

If changes don't take effect immediately, run this command in terminal to restart the `deepseek-harness` web server:

```bash
fuser -k 3080/tcp 2>/dev/null || true
cd ~/Desktop/deepseek-harness && npx tsx apps/cli/src/bin.ts web &
```

---

## 📞 Support & Troubleshooting

* **Check status**: `curl http://127.0.0.1:3080/`
* **Check local proxy**: `curl http://127.0.0.1:20128/v1/models`
