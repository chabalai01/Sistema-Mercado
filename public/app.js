// Variáveis globais
let usuario = null;
let produtos = [];
let cart = [];
let vendas = [];

// API base URL
const API_URL = '/api';

// Funções de utilidade
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

async function apiRequest(endpoint, method = 'GET', data = null) {
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json'
    }
  };
  
  if (data) {
    options.body = JSON.stringify(data);
  }
  
  const token = localStorage.getItem('token');
  if (token) {
    options.headers['Authorization'] = `Bearer ${token}`;
  }
  
  try {
    const response = await fetch(`${API_URL}${endpoint}`, options);
    
    // Verificar se a resposta é JSON
    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      const text = await response.text();
      throw new Error(`Erro do servidor: ${text || 'Resposta inválida'}`);
    }
    
    const result = await response.json();
    
    if (!response.ok) {
      throw new Error(result.erro || `Erro ${response.status}: ${result.message || 'Erro na requisição'}`);
    }
    
    return result;
  } catch (error) {
    if (error instanceof SyntaxError && error.message.includes('JSON')) {
      throw new Error('Resposta inválida do servidor. Verifique se o servidor está rodando.');
    }
    throw error;
  }
}

// Funções de autenticação
async function login(username, password) {
  try {
    const user = await apiRequest('/login', 'POST', { username, password });
    localStorage.setItem('token', user.token);
    localStorage.setItem('usuario', JSON.stringify(user));
    usuario = user;
    showDashboard();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  usuario = null;
  location.reload();
}

function showDashboard() {
  document.getElementById('login-section').style.display = 'none';
  document.getElementById('dashboard').style.display = 'block';
  
  // Atualizar informações do usuário
  document.getElementById('user-name').textContent = usuario.nome;
  document.getElementById('user-role').textContent = getRoleLabel(usuario.funcao);
  
  // Mostrar menu baseado na função
  showMenuByRole(usuario.funcao);
  
  // Carregar dados iniciais
  loadInitialData();
}

function getRoleLabel(role) {
  const labels = {
    'admin': 'Administrador',
    'estoquista': 'Estoquista',
    'vendedor': 'Vendedor'
  };
  return labels[role] || role;
}

function showMenuByRole(role) {
  const menu = document.getElementById('sidebar-menu');
  let menuHTML = '';
  
  if (role === 'admin' || role === 'estoquista') {
    menuHTML += `
      <li><a href="#" class="active" data-page="produtos"><i>📦</i> Produtos</a></li>
      <li><a href="#" data-page="estoque"><i>📋</i> Controle de Estoque</a></li>
    `;
  }
  
  if (role === 'admin' || role === 'vendedor') {
    menuHTML += `
      <li><a href="#" data-page="caixa"><i>💰</i> Caixa</a></li>
      <li><a href="#" data-page="vendas"><i>📊</i> Vendas</a></li>
    `;
  }
  
  if (role === 'admin') {
    menuHTML += `
      <li><a href="#" data-page="relatorios"><i>📈</i> Relatórios</a></li>
      <li><a href="#" data-page="usuarios"><i>👥</i> Usuários</a></li>
    `;
  }
  
  menu.innerHTML = menuHTML;
  
  // Adicionar event listeners
  menu.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = e.target.closest('a').dataset.page;
      showPage(page);
      
      menu.querySelectorAll('a').forEach(l => l.classList.remove('active'));
      e.target.closest('a').classList.add('active');
    });
  });
  
  // Mostrar primeira página
  if (menuHTML.includes('data-page="produtos"')) {
    showPage('produtos');
  } else if (menuHTML.includes('data-page="caixa"')) {
    showPage('caixa');
  }
}

function showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
  const pageElement = document.getElementById(`page-${page}`);
  if (pageElement) {
    pageElement.style.display = 'block';
  }
}

async function loadInitialData() {
  try {
    await Promise.all([
      loadProdutos(),
      loadVendas()
    ]);
  } catch (error) {
    console.error('Erro ao carregar dados:', error);
  }
}

// Funções de Produtos
async function loadProdutos() {
  produtos = await apiRequest('/produtos');
  renderProductList();
  renderProductGrid();
}

function renderProductList() {
  const tbody = document.getElementById('products-table-body');
  if (!tbody) return;
  
  tbody.innerHTML = produtos.map(p => `
    <tr>
      <td>${p.codigo_barras}</td>
      <td>${p.nome}</td>
      <td>R$ ${parseFloat(p.preco_venda).toFixed(2)}</td>
      <td>${p.estoque}</td>
      <td>
        <span class="badge ${p.estoque <= 5 ? 'badge-danger' : 'badge-success'}">
          ${p.estoque <= 5 ? 'Baixo' : 'Normal'}
        </span>
      </td>
      <td>
        <button class="btn btn-warning" onclick="editProduct(${p.id})" style="padding: 5px 10px; margin-right: 5px;">✏️</button>
        <button class="btn btn-danger" onclick="deleteProduct(${p.id})" style="padding: 5px 10px;">🗑️</button>
      </td>
    </tr>
  `).join('');
}

function renderProductGrid() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;
  
  grid.innerHTML = produtos.map(p => `
    <div class="product-card" onclick="addToCart(${p.id})">
      <h4>${p.nome}</h4>
      <div class="price">R$ ${parseFloat(p.preco_venda).toFixed(2)}</div>
      <div class="stock">Estoque: ${p.estoque}</div>
    </div>
  `).join('');
}

async function saveProduct(e) {
  e.preventDefault();
  
  const formData = {
    codigo_barras: document.getElementById('produto-codigo').value,
    nome: document.getElementById('produto-nome').value,
    preco_compra: parseFloat(document.getElementById('produto-preco-compra').value),
    preco_venda: parseFloat(document.getElementById('produto-preco-venda').value),
    estoque: parseInt(document.getElementById('produto-estoque').value),
    fornecedor: document.getElementById('produto-fornecedor').value
  };
  
  const productId = document.getElementById('produto-id').value;
  
  try {
    if (productId) {
      await apiRequest(`/produtos/${productId}`, 'PUT', formData);
      showToast('Produto atualizado com sucesso!');
    } else {
      await apiRequest('/produtos', 'POST', formData);
      showToast('Produto criado com sucesso!');
    }
    
    closeModal('product-modal');
    await loadProdutos();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function editProduct(id) {
  const produto = produtos.find(p => p.id === id);
  if (!produto) return;
  
  document.getElementById('produto-id').value = produto.id;
  document.getElementById('produto-codigo').value = produto.codigo_barras;
  document.getElementById('produto-codigo').disabled = true;
  document.getElementById('produto-nome').value = produto.nome;
  document.getElementById('produto-preco-compra').value = produto.preco_compra;
  document.getElementById('produto-preco-venda').value = produto.preco_venda;
  document.getElementById('produto-estoque').value = produto.estoque;
  document.getElementById('produto-fornecedor').value = produto.fornecedor || '';
  
  document.getElementById('product-modal-title').textContent = 'Editar Produto';
  openModal('product-modal');
}

async function deleteProduct(id) {
  if (!confirm('Tem certeza que deseja excluir este produto?')) return;
  
  try {
    await apiRequest(`/produtos/${id}`, 'DELETE');
    showToast('Produto excluído com sucesso!');
    await loadProdutos();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function openProductModal() {
  document.getElementById('produto-form').reset();
  document.getElementById('produto-id').value = '';
  document.getElementById('produto-codigo').disabled = false;
  document.getElementById('product-modal-title').textContent = 'Novo Produto';
  openModal('product-modal');
}

// Funções do Carrinho
function addToCart(productId) {
  const produto = produtos.find(p => p.id === productId);
  if (!produto) return;
  
  if (produto.estoque <= 0) {
    showToast('Produto sem estoque!', 'error');
    return;
  }
  
  const existingItem = cart.find(item => item.produto_id === productId);
  
  if (existingItem) {
    if (existingItem.quantidade >= produto.estoque) {
      showToast('Estoque insuficiente!', 'error');
      return;
    }
    existingItem.quantidade++;
    existingItem.subtotal = existingItem.quantidade * existingItem.preco_unitario;
  } else {
    cart.push({
      produto_id: produto.id,
      codigo_barras: produto.codigo_barras,
      nome: produto.nome,
      preco_unitario: parseFloat(produto.preco_venda),
      quantidade: 1,
      subtotal: parseFloat(produto.preco_venda)
    });
  }
  
  renderCart();
}

function removeFromCart(productId) {
  cart = cart.filter(item => item.produto_id !== productId);
  renderCart();
}

function updateCartQuantity(productId, change) {
  const item = cart.find(i => i.produto_id === productId);
  if (!item) return;
  
  const produto = produtos.find(p => p.id === productId);
  
  item.quantidade += change;
  
  if (item.quantidade <= 0) {
    removeFromCart(productId);
    return;
  }
  
  if (item.quantidade > produto.estoque) {
    showToast('Estoque insuficiente!', 'error');
    item.quantidade = produto.estoque;
  }
  
  item.subtotal = item.quantidade * item.preco_unitario;
  renderCart();
}

function renderCart() {
  const cartItems = document.getElementById('cart-items');
  const cartTotal = document.getElementById('cart-total-value');
  
  if (!cartItems) return;
  
  if (cart.length === 0) {
    cartItems.innerHTML = '<p style="text-align: center; color: #7f8c8d; padding: 20px;">Carrinho vazio</p>';
    cartTotal.textContent = 'R$ 0,00';
    return;
  }
  
  cartItems.innerHTML = cart.map(item => `
    <div class="cart-item">
      <div class="info">
        <h4>${item.nome}</h4>
        <p>R$ ${item.preco_unitario.toFixed(2)}</p>
      </div>
      <div class="actions">
        <div class="qty">
          <button onclick="updateCartQuantity(${item.produto_id}, -1)">-</button>
          <span>${item.quantidade}</span>
          <button onclick="updateCartQuantity(${item.produto_id}, 1)">+</button>
        </div>
        <span style="font-weight: bold; color: #27ae60;">R$ ${item.subtotal.toFixed(2)}</span>
        <button onclick="removeFromCart(${item.produto_id})" style="background: none; border: none; cursor: pointer; font-size: 18px;">🗑️</button>
      </div>
    </div>
  `).join('');
  
  const total = cart.reduce((sum, item) => sum + item.subtotal, 0);
  cartTotal.textContent = `R$ ${total.toFixed(2)}`;
}

async function finalizeSale() {
  if (cart.length === 0) {
    showToast('Carrinho vazio!', 'error');
    return;
  }
  
  const formaPagamento = document.getElementById('payment-method').value;
  
  try {
    await apiRequest('/vendas', 'POST', {
      itens: cart,
      forma_pagamento: formaPagamento
    });
    
    showToast('Venda finalizada com sucesso!');
    cart = [];
    renderCart();
    await loadProdutos();
    await loadVendas();
    await loadStats();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// Funções de Vendas
async function loadVendas() {
  vendas = await apiRequest('/vendas');
  renderVendas();
  await loadStats();
}

function renderVendas() {
  const tbody = document.getElementById('vendas-table-body');
  if (!tbody) return;
  
  tbody.innerHTML = vendas.map(v => `
    <tr>
      <td>${new Date(v.created_at).toLocaleString('pt-BR')}</td>
      <td>${v.vendedor}</td>
      <td>R$ ${parseFloat(v.valor_total).toFixed(2)}</td>
      <td>${v.forma_pagamento}</td>
      <td>
        <span class="badge badge-success">${v.status}</span>
      </td>
    </tr>
  `).join('');
}

async function loadStats() {
  try {
    const [vendasHoje, produtosBaixoEstoque] = await Promise.all([
      apiRequest('/relatorios/vendas-hoje'),
      apiRequest('/relatorios/produtos-baixo-estoque')
    ]);
    
    const statVendas = document.getElementById('stat-vendas');
    const statTotal = document.getElementById('stat-total');
    const statEstoque = document.getElementById('stat-estoque');
    
    if (statVendas) statVendas.textContent = vendasHoje.quantidade || 0;
    if (statTotal) statTotal.textContent = `R$ ${(vendasHoje.total || 0).toFixed(2)}`;
    if (statEstoque) statEstoque.textContent = produtosBaixoEstoque.length;
    
    // Render produtos com baixo estoque
    const baixoEstoqueList = document.getElementById('baixo-estoque-list');
    if (baixoEstoqueList) {
      if (produtosBaixoEstoque.length === 0) {
        baixoEstoqueList.innerHTML = '<p style="text-align: center; color: #27ae60;">Nenhum produto com estoque baixo!</p>';
      } else {
        baixoEstoqueList.innerHTML = produtosBaixoEstoque.map(p => `
          <div style="display: flex; justify-content: space-between; padding: 10px; border-bottom: 1px solid #eee;">
            <span>${p.nome}</span>
            <span class="badge badge-danger">${p.estoque} un</span>
          </div>
        `).join('');
      }
    }
  } catch (error) {
    console.error('Erro ao carregar estatísticas:', error);
  }
}

// Funções de Modal
function openModal(modalId) {
  document.getElementById(modalId).classList.add('active');
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('active');
}

// Fechar modal ao clicar fora
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal')) {
    e.target.classList.remove('active');
  }
});

// Event Listeners
document.getElementById('login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  login(username, password);
});

document.getElementById('logout-btn').addEventListener('click', logout);

document.getElementById('produto-form').addEventListener('submit', saveProduct);

document.getElementById('finalize-sale-btn').addEventListener('click', finalizeSale);

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
  const token = localStorage.getItem('token');
  const usuarioData = localStorage.getItem('usuario');
  
  if (token && usuarioData) {
    usuario = JSON.parse(usuarioData);
    showDashboard();
  }
});
