const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'mercado.db');

let db = null;

async function initDatabase() {
  const SQL = await initSqlJs();
  
  // Carregar banco existente ou criar novo
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }
  
  // Criar tabelas
  db.run(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      nome TEXT NOT NULL,
      funcao TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS produtos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo_barras TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      preco_compra REAL NOT NULL,
      preco_venda REAL NOT NULL,
      estoque INTEGER NOT NULL DEFAULT 0,
      fornecedor TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS vendas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id INTEGER NOT NULL,
      valor_total REAL NOT NULL,
      forma_pagamento TEXT NOT NULL,
      status TEXT DEFAULT 'concluida',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS itens_venda (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venda_id INTEGER NOT NULL,
      produto_id INTEGER NOT NULL,
      quantidade INTEGER NOT NULL,
      preco_unitario REAL NOT NULL,
      subtotal REAL NOT NULL,
      FOREIGN KEY (venda_id) REFERENCES vendas(id),
      FOREIGN KEY (produto_id) REFERENCES produtos(id)
    )
  `);
  
  // Criar usuários padrão se não existirem
  const usuariosPadrao = [
    { username: 'admin', password: 'admin123', nome: 'Administrador', funcao: 'admin' },
    { username: 'estoquista', password: 'estoque123', nome: 'José Silva', funcao: 'estoquista' },
    { username: 'vendedor', password: 'venda123', nome: 'Maria Santos', funcao: 'vendedor' }
  ];
  
  usuariosPadrao.forEach(user => {
    try {
      const hashedPassword = bcrypt.hashSync(user.password, 10);
      db.run(`INSERT OR IGNORE INTO usuarios (username, password, nome, funcao) VALUES (?, ?, ?, ?)`,
        [user.username, hashedPassword, user.nome, user.funcao]);
    } catch (err) {
      // Usuário já existe
    }
  });
  
  saveDatabase();
  
  // Criar arquivo txt com cadastros
  const txtContent = `
=== SISTEMA DE MERCADO - CADASTROS DE ACESSO ===
Gerado em: ${new Date().toLocaleString('pt-BR')}

USUÁRIOS CADASTRADOS:
=====================

1. ADMINISTRADOR
   Usuário: admin
   Senha: admin123
   Função: Administrador (acesso total)

2. ESTOQUISTA
   Usuário: estoquista
   Senha: estoque123
   Função: Cadastro e gestão de produtos

3. VENDEDOR
   Usuário: vendedor
   Senha: venda123
   Função: Caixa e vendas

===========================
ACESSO AO SISTEMA:
===========================
1. Abra o navegador
2. Acesse: http://localhost:3000
3. Faça login com as credenciais acima

===========================
FUNCIONALIDADES POR TIPO:
===========================
- ADMIN: Todas as funcionalidades
- ESTOQUISTA: Cadastro de produtos, edição, consulta
- VENDEDOR: Caixa, registro de vendas, histórico

===========================
`;
  fs.writeFileSync('cadastros_acesso.txt', txtContent);
  
  return db;
}

function saveDatabase() {
  if (db) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  }
}

// Helper functions
function all(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length > 0) {
    stmt.bind(params);
  }
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

function get(sql, params = []) {
  const results = all(sql, params);
  return results[0] || null;
}

function run(sql, params = []) {
  db.run(sql, params);
  saveDatabase();
  return {
    lastInsertRowid: db.exec("SELECT last_insert_rowid()")[0]?.values[0]?.[0] || 0
  };
}

function prepare(sql) {
  return {
    run: (...params) => run(sql, params),
    get: (...params) => get(sql, params),
    all: (...params) => all(sql, params)
  };
}

module.exports = {
  initDatabase,
  saveDatabase,
  all,
  get,
  run,
  prepare,
  getDb: () => db
};
