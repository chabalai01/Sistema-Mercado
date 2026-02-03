const express = require('express');
const bcrypt = require('bcryptjs');
const { initDatabase, get, all, run, prepare, saveDatabase } = require('./database');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static('public'));

// Middleware de autenticação simples
const autenticar = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ erro: 'Não autorizado' });
  }
  
  const usuario = get('SELECT * FROM usuarios WHERE id = ?', [parseInt(token)]);
  if (!usuario) {
    return res.status(401).json({ erro: 'Usuário não encontrado' });
  }
  req.usuario = usuario;
  next();
};

// API de Login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  
  const usuario = get('SELECT * FROM usuarios WHERE username = ?', [username]);
  
  if (!usuario || !bcrypt.compareSync(password, usuario.password)) {
    return res.status(401).json({ erro: 'Credenciais inválidas' });
  }
  
  res.json({
    id: usuario.id,
    nome: usuario.nome,
    funcao: usuario.funcao,
    token: usuario.id
  });
});

// API de Usuários (apenas admin)
app.get('/api/usuarios', autenticar, (req, res) => {
  if (req.usuario.funcao !== 'admin') {
    return res.status(403).json({ erro: 'Acesso negado' });
  }
  const usuarios = all('SELECT id, username, nome, funcao, created_at FROM usuarios');
  res.json(usuarios);
});

// API de Produtos
app.get('/api/produtos', autenticar, (req, res) => {
  const produtos = all('SELECT * FROM produtos ORDER BY nome');
  res.json(produtos);
});

app.get('/api/produtos/:codigo_barras', autenticar, (req, res) => {
  const produto = get('SELECT * FROM produtos WHERE codigo_barras = ?', [req.params.codigo_barras]);
  if (!produto) {
    return res.status(404).json({ erro: 'Produto não encontrado' });
  }
  res.json(produto);
});

app.post('/api/produtos', autenticar, (req, res) => {
  if (req.usuario.funcao !== 'estoquista' && req.usuario.funcao !== 'admin') {
    return res.status(403).json({ erro: 'Acesso negado' });
  }
  
  const { codigo_barras, nome, preco_compra, preco_venda, estoque, fornecedor } = req.body;
  
  try {
    const result = run(`
      INSERT INTO produtos (codigo_barras, nome, preco_compra, preco_venda, estoque, fornecedor)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [codigo_barras, nome, preco_compra, preco_venda, estoque || 0, fornecedor || '']);
    
    const novoProduto = get('SELECT * FROM produtos WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json(novoProduto);
  } catch (err) {
    if (err.message.includes('UNIQUE constraint')) {
      return res.status(400).json({ erro: 'Código de barras já existe' });
    }
    res.status(500).json({ erro: 'Erro ao criar produto' });
  }
});

app.put('/api/produtos/:id', autenticar, (req, res) => {
  if (req.usuario.funcao !== 'estoquista' && req.usuario.funcao !== 'admin') {
    return res.status(403).json({ erro: 'Acesso negado' });
  }
  
  const { nome, preco_compra, preco_venda, estoque, fornecedor } = req.body;
  
  run(`
    UPDATE produtos SET nome = ?, preco_compra = ?, preco_venda = ?, estoque = ?, fornecedor = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `, [nome, preco_compra, preco_venda, estoque, fornecedor, req.params.id]);
  
  const produto = get('SELECT * FROM produtos WHERE id = ?', [req.params.id]);
  res.json(produto);
});

app.delete('/api/produtos/:id', autenticar, (req, res) => {
  if (req.usuario.funcao !== 'estoquista' && req.usuario.funcao !== 'admin') {
    return res.status(403).json({ erro: 'Acesso negado' });
  }
  
  run('DELETE FROM produtos WHERE id = ?', [req.params.id]);
  res.json({ sucesso: true });
});

// API de Vendas
app.get('/api/vendas', autenticar, (req, res) => {
  const vendas = all(`
    SELECT v.*, u.nome as vendedor
    FROM vendas v
    JOIN usuarios u ON v.usuario_id = u.id
    ORDER BY v.created_at DESC
  `);
  res.json(vendas);
});

app.post('/api/vendas', autenticar, (req, res) => {
  if (req.usuario.funcao !== 'vendedor' && req.usuario.funcao !== 'admin') {
    return res.status(403).json({ erro: 'Acesso negado' });
  }
  
  const { itens, forma_pagamento } = req.body;
  
  const valor_total = itens.reduce((sum, item) => sum + item.subtotal, 0);
  
  try {
    const result = run(`
      INSERT INTO vendas (usuario_id, valor_total, forma_pagamento)
      VALUES (?, ?, ?)
    `, [req.usuario.id, valor_total, forma_pagamento]);
    
    const venda_id = result.lastInsertRowid;
    
    itens.forEach(item => {
      run(`
        INSERT INTO itens_venda (venda_id, produto_id, quantidade, preco_unitario, subtotal)
        VALUES (?, ?, ?, ?, ?)
      `, [venda_id, item.produto_id, item.quantidade, item.preco_unitario, item.subtotal]);
      
      run(`UPDATE produtos SET estoque = estoque - ? WHERE id = ?`, [item.quantidade, item.produto_id]);
    });
    
    const venda = get(`
      SELECT v.*, u.nome as vendedor
      FROM vendas v
      JOIN usuarios u ON v.usuario_id = u.id
      WHERE v.id = ?
    `, [venda_id]);
    
    res.status(201).json(venda);
  } catch (err) {
    console.error(err);
    res.status(500).json({ erro: 'Erro ao registrar venda' });
  }
});

// API de Relatórios
app.get('/api/relatorios/vendas-hoje', autenticar, (req, res) => {
  const vendas = get(`
    SELECT SUM(valor_total) as total, COUNT(*) as quantidade
    FROM vendas
    WHERE DATE(created_at) = DATE('now', 'localtime')
  `);
  res.json(vendas || { total: 0, quantidade: 0 });
});

app.get('/api/relatorios/produtos-baixo-estoque', autenticar, (req, res) => {
  const produtos = all(`
    SELECT * FROM produtos WHERE estoque <= 5 ORDER BY estoque ASC
  `);
  res.json(produtos);
});

// Servir arquivos estáticos
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Inicializar banco e iniciar servidor
async function start() {
  await initDatabase();
  app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
  });
}

start();
