require('dotenv').config();

const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { createClient } = require('@supabase/supabase-js');

const app = express();

const PORT = process.env.PORT || 10000;
const FRONTEND_URL = process.env.FRONTEND_URL || '*';
const STAFF_PASSWORD = process.env.STAFF_PASSWORD;
const JWT_SECRET = process.env.JWT_SECRET;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DISCORD_WEBHOOK_FORMULARIOS = process.env.DISCORD_WEBHOOK_FORMULARIOS || '';
const DISCORD_WEBHOOK_LOGS = process.env.DISCORD_WEBHOOK_LOGS || '';

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !STAFF_PASSWORD || !JWT_SECRET) {
  console.warn('AVISO: confira as variáveis SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STAFF_PASSWORD e JWT_SECRET.');
}

app.use(express.json({ limit: '1mb' }));
app.use(cors({
  origin: FRONTEND_URL === '*' ? '*' : [FRONTEND_URL, 'http://localhost:5500', 'http://127.0.0.1:5500'],
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function criarToken() {
  return jwt.sign({ role: 'staff' }, JWT_SECRET, { expiresIn: '12h' });
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== 'staff') throw new Error('sem permissao');
    next();
  } catch (_) {
    return res.status(401).json({ ok: false, erro: 'Login inválido ou expirado.' });
  }
}

async function registrar(acao, detalhes) {
  const { error } = await supabase.from('historico').insert({ acao, detalhes });
  if (error) console.log('Erro ao registrar histórico:', error.message);

  if (DISCORD_WEBHOOK_LOGS) {
    try {
      await enviarDiscord(DISCORD_WEBHOOK_LOGS, `**${acao}**\n${detalhes || ''}`);
    } catch (_) {}
  }
}

async function enviarDiscord(webhook, content) {
  if (!webhook) return;
  await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content })
  });
}

app.get('/', (_, res) => {
  res.json({ online: true, projeto: 'ABCD Paulista API' });
});

app.get('/health', (_, res) => {
  res.json({ ok: true, online: true });
});

app.post('/api/login', (req, res) => {
  const { senha } = req.body || {};
  if (!senha || senha !== STAFF_PASSWORD) {
    return res.status(401).json({ ok: false, erro: 'Senha incorreta.' });
  }
  return res.json({ ok: true, token: criarToken() });
});

app.get('/api/orgs', async (_, res) => {
  const { data, error } = await supabase
    .from('orgs')
    .select('*')
    .order('categoria', { ascending: true })
    .order('tipo', { ascending: true })
    .order('nome', { ascending: true });

  if (error) return res.status(500).json({ ok: false, erro: error.message });
  res.json({ ok: true, data });
});

app.post('/api/orgs', auth, async (req, res) => {
  const { categoria, tipo, nome, status } = req.body || {};
  if (!categoria || !tipo || !nome) {
    return res.status(400).json({ ok: false, erro: 'Categoria, tipo e nome são obrigatórios.' });
  }

  const finalStatus = ['livre', 'privada', 'ocupada'].includes(status) ? status : 'livre';
  const { data, error } = await supabase
    .from('orgs')
    .insert({ categoria, tipo, nome, status: finalStatus })
    .select()
    .single();

  if (error) return res.status(400).json({ ok: false, erro: error.message });
  await registrar('CRIAR_ORG', `${categoria} / ${tipo} / ${nome} criada como ${finalStatus}`);
  res.json({ ok: true, data });
});

app.patch('/api/orgs/:id/status', auth, async (req, res) => {
  const { status } = req.body || {};
  if (!['livre', 'privada', 'ocupada'].includes(status)) {
    return res.status(400).json({ ok: false, erro: 'Status inválido.' });
  }

  const { data, error } = await supabase
    .from('orgs')
    .update({ status })
    .eq('id', req.params.id)
    .select()
    .single();

  if (error) return res.status(400).json({ ok: false, erro: error.message });
  await registrar('ALTERAR_STATUS', `${data.nome} alterada para ${status}`);
  res.json({ ok: true, data });
});

app.post('/api/formularios', async (req, res) => {
  const body = req.body || {};
  const quantidade = Number(body.quantidade_membros);

  if (!body.org_id) return res.status(400).json({ ok: false, erro: 'Selecione uma FAC/ORG.' });
  if (!quantidade || quantidade < 15) {
    return res.status(400).json({ ok: false, erro: 'Para assumir precisa ter no mínimo 15 pessoas.' });
  }

  const campos = ['nome_grupo', 'historia', 'lider_info', 'account_id', 'nome_completo', 'data_nascimento', 'discord_id', 'steam_hex'];
  for (const campo of campos) {
    if (!String(body[campo] || '').trim()) {
      return res.status(400).json({ ok: false, erro: `Campo obrigatório: ${campo}` });
    }
  }

  const payload = {
    org_id: body.org_id,
    nome_grupo: body.nome_grupo,
    historia: body.historia,
    quantidade_membros: quantidade,
    lider_info: body.lider_info,
    account_id: body.account_id,
    nome_completo: body.nome_completo,
    data_nascimento: body.data_nascimento,
    discord_id: body.discord_id,
    steam_hex: body.steam_hex,
    status: 'pendente'
  };

  const { data, error } = await supabase.from('formularios').insert(payload).select().single();
  if (error) return res.status(400).json({ ok: false, erro: error.message });

  await registrar('FORMULARIO_ENVIADO', `${payload.nome_grupo} enviou formulário para assumir.`);

  if (DISCORD_WEBHOOK_FORMULARIOS) {
    await enviarDiscord(DISCORD_WEBHOOK_FORMULARIOS,
      `📋 **Novo formulário de assumir**\n` +
      `**Grupo:** ${payload.nome_grupo}\n` +
      `**Membros:** ${payload.quantidade_membros}\n` +
      `**Líder:** ${payload.nome_completo}\n` +
      `**Discord ID:** ${payload.discord_id}`
    ).catch(() => {});
  }

  res.json({ ok: true, data });
});

app.get('/api/formularios', auth, async (_, res) => {
  const { data, error } = await supabase
    .from('formularios')
    .select('*, orgs(*)')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ ok: false, erro: error.message });
  res.json({ ok: true, data });
});

app.patch('/api/formularios/:id/status', auth, async (req, res) => {
  const { status } = req.body || {};
  if (!['pendente', 'aprovado', 'reprovado'].includes(status)) {
    return res.status(400).json({ ok: false, erro: 'Status inválido.' });
  }

  const { data, error } = await supabase
    .from('formularios')
    .update({ status })
    .eq('id', req.params.id)
    .select('*, orgs(*)')
    .single();

  if (error) return res.status(400).json({ ok: false, erro: error.message });
  await registrar('ALTERAR_FORMULARIO', `Formulário ${data.nome_grupo} alterado para ${status}`);
  res.json({ ok: true, data });
});

app.get('/api/historico', auth, async (_, res) => {
  const { data, error } = await supabase
    .from('historico')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) return res.status(500).json({ ok: false, erro: error.message });
  res.json({ ok: true, data });
});

app.delete('/api/formularios/:id', auth, async (req, res) => {
  const { error } = await supabase
    .from('formularios')
    .delete()
    .eq('id', req.params.id);

  if (error) {
    return res.status(400).json({ erro: error.message });
  }

  res.json({ ok: true });
});app.listen(PORT, () => console.log(`API online na porta ${PORT}`));

app.delete('/api/formularios/:id', auth, async (req, res) => {
  const { error } = await supabase
    .from('formularios')
    .delete()
    .eq('id', req.params.id);

  if (error) return res.status(400).json({ erro: error.message });

  await supabase
    .from('historico')
    .insert({
      acao: 'FORMULARIO_APAGADO',
      detalhes: `Formulário ${req.params.id} apagado`
    });

  res.json({ ok: true });
});

app.patch('/api/formularios/:id/status', auth, async (req, res) => {
  const { status } = req.body;

  const { data, error } = await supabase
    .from('formularios')
    .update({ status })
    .eq('id', req.params.id)
    .select()
    .single();

  if (error) {
    return res.status(400).json({ erro: error.message });
  }

  res.json(data);
});
