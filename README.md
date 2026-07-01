# Backend ABCD Paulista

## Variáveis no Render

Coloque estas variáveis em Environment:

```env
PORT=10000
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_COLE_AQUI
STAFF_PASSWORD=SUA_SENHA_DO_PAINEL
JWT_SECRET=UMA_CHAVE_GRANDE_ALEATORIA
FRONTEND_URL=https://SEU-USUARIO.github.io/SEU-REPOSITORIO
DISCORD_WEBHOOK_FORMULARIOS=
DISCORD_WEBHOOK_LOGS=
```

## Deploy no Render

- Build Command: `npm install`
- Start Command: `npm start`

Teste depois:

```txt
https://SUA-URL-DO-RENDER.onrender.com/health
```

Se aparecer `{ "ok": true }`, está funcionando.
