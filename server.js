require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(express.json());
app.use(cors({ origin: '*'}));

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const STAFF_PASSWORD = process.env.STAFF_PASSWORD || 'ABCD2026';

function auth(req, res, next){
  const token = req.headers.authorization?.replace('Bearer ', '');
  if(token !== STAFF_PASSWORD) return res.status(401).json({erro:'Senha inválida'});
  next();
}

app.get('/', (req,res)=> res.json({online:true, projeto:'ABCD Paulista API'}));

app.post('/api/login', (req,res)=>{
  if(req.body.senha === STAFF_PASSWORD) return res.json({ok:true, token: STAFF_PASSWORD});
  return res.status(401).json({ok:false, erro:'Senha incorreta'});
});

app.get('/api/orgs', async (req,res)=>{
  const { data, error } = await supabase.from('orgs').select('*').order('categoria').order('tipo').order('nome');
  if(error) return res.status(500).json({erro:error.message});
  res.json(data);
});

app.post('/api/orgs', auth, async (req,res)=>{
  const { categoria, tipo, nome, status } = req.body;
  const { data, error } = await supabase.from('orgs').insert({categoria,tipo,nome,status: status || 'livre'}).select().single();
  if(error) return res.status(400).json({erro:error.message});
  await supabase.from('historico').insert({acao:'CRIAR_ORG', detalhes:`${categoria} / ${tipo} / ${nome} criada como ${status || 'livre'}`});
  res.json(data);
});

app.patch('/api/orgs/:id/status', auth, async (req,res)=>{
  const { status } = req.body;
  const { data, error } = await supabase.from('orgs').update({status}).eq('id', req.params.id).select().single();
  if(error) return res.status(400).json({erro:error.message});
  await supabase.from('historico').insert({acao:'ALTERAR_STATUS', detalhes:`${data.nome} alterada para ${status}`});
  res.json(data);
});

app.post('/api/formularios', async (req,res)=>{
  if(Number(req.body.quantidade_membros) < 15) return res.status(400).json({erro:'Para assumir precisa ter no mínimo 15 pessoas.'});
  const payload = {
    org_id: req.body.org_id,
    nome_grupo: req.body.nome_grupo,
    historia: req.body.historia,
    quantidade_membros: Number(req.body.quantidade_membros),
    lider_info: req.body.lider_info,
    account_id: req.body.account_id,
    nome_completo: req.body.nome_completo,
    data_nascimento: req.body.data_nascimento,
    discord_id: req.body.discord_id,
    steam_hex: req.body.steam_hex
  };
  const { data, error } = await supabase.from('formularios').insert(payload).select().single();
  if(error) return res.status(400).json({erro:error.message});
  await supabase.from('historico').insert({acao:'FORMULARIO_ENVIADO', detalhes:`${payload.nome_grupo} enviou formulário`});
  res.json(data);
});

app.get('/api/formularios', auth, async (req,res)=>{
  const { data, error } = await supabase.from('formularios').select('*, orgs(*)').order('created_at',{ascending:false});
  if(error) return res.status(500).json({erro:error.message});
  res.json(data);
});

app.get('/api/historico', auth, async (req,res)=>{
  const { data, error } = await supabase.from('historico').select('*').order('created_at',{ascending:false}).limit(100);
  if(error) return res.status(500).json({erro:error.message});
  res.json(data);
});

const port = process.env.PORT || 3000;
app.listen(port, ()=> console.log('API online na porta ' + port));
