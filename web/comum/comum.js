// Código comum às telas logadas (recepção, triagem, médico e painel): sessão,
// chamadas à API, constantes de exibição e utilitários. Carregado antes do script da página.

const API_BASE_URL = window.location.origin;
const PAGINA_LOGIN = '/auth/login.html';
const PAGINA_PAINEL = '/painel/painel.html';
const PAGINA_INICIAL_POR_CARGO = {
  Recepcionista: '/recepcao/recepcao.html',
  Enfermeiro: '/triagem/triagem.html',
  Medico: '/medico/medico.html'
};
const TEMPO_TOAST_MS = 3500;

// Lista de atendimentos exibida pela página (preenchida por carregarAtendimentos).
let atendimentos = [];

/* ---------------- API ---------------- */

// Único ponto que chama fetch: monta a URL, envia JSON e converte erro em exceção.
// Em 401 (sessão expirada ou ausente) volta para o login.
async function apiRequest(caminho, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_BASE_URL}${caminho}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!response.ok) {
    if (response.status === 401) window.location.replace(PAGINA_LOGIN);
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.erro || `Falha na API (${response.status})`);
  }
  if (response.status === 204) return null;
  return response.json();
}

const caminhoAtendimento = (codigo) => `/atendimentos/${encodeURIComponent(codigo)}`;

async function apiMe() {
  return (await apiRequest('/auth/me')).dados;
}

async function apiLogout() {
  await apiRequest('/auth/logout', { method: 'POST' });
}

async function apiListarAtendimentos() {
  const payload = await apiRequest('/atendimentos');
  return Array.isArray(payload.dados) ? payload.dados : [];
}

// Recepção: o servidor grava o paciente (pelo CPF) e o atendimento numa transação.
async function apiCriarAtendimento(paciente) {
  return (await apiRequest('/atendimentos', { method: 'POST', body: paciente })).dados;
}

async function apiAlterarPaciente(codigo, paciente) {
  return (await apiRequest(caminhoAtendimento(codigo), { method: 'PUT', body: paciente })).dados;
}

// Enfermagem: a triagem sempre encaminha o paciente ao médico.
async function apiRegistrarTriagem(codigo, triagem) {
  const body = { status: 'aguardando-medico', triagem };
  return (await apiRequest(caminhoAtendimento(codigo), { method: 'PUT', body })).dados;
}

// Médico: a consulta confirmada encerra o atendimento com alta.
async function apiRegistrarConsulta(codigo, medico) {
  const body = { status: 'confirmado', medico };
  return (await apiRequest(caminhoAtendimento(codigo), { method: 'PUT', body })).dados;
}

async function apiCancelarAtendimento(codigo) {
  await apiRequest(caminhoAtendimento(codigo), { method: 'DELETE' });
}

/* ---------------- Sessão ---------------- */

// Busca o usuário logado assim que a página abre; as demais funções aguardam esta promessa.
const sessao = carregarSessao();

async function carregarSessao() {
  const usuario = await apiMe();
  filtrarMenu(usuario.cargo);
  mostrarConta(usuario);
  // Só agora a página aparece (o CSS esconde .app até a classe "autenticado").
  document.body.classList.add('autenticado');
  return usuario;
}

// Deixa no menu apenas a área do cargo e o painel (o servidor também bloqueia as outras).
function filtrarMenu(cargo) {
  const inicio = PAGINA_INICIAL_POR_CARGO[cargo];
  document.querySelectorAll('.sidebar nav a').forEach((link) => {
    const caminho = new URL(link.href).pathname;
    if (caminho !== inicio && caminho !== PAGINA_PAINEL) link.remove();
  });
}

function mostrarConta(usuario) {
  const sidebar = document.querySelector('.sidebar');
  if (!sidebar) return;
  const conta = document.createElement('div');
  conta.className = 'conta';
  const nome = document.createElement('strong');
  nome.textContent = usuario.nome_completo;
  const cargo = document.createElement('span');
  cargo.textContent = usuario.cargo;
  const sair = document.createElement('button');
  sair.type = 'button';
  sair.className = 'btn btn-secondary';
  sair.textContent = 'Sair';
  sair.addEventListener('click', sairDoSistema);
  conta.append(nome, cargo, sair);
  sidebar.appendChild(conta);
}

async function sairDoSistema() {
  try {
    await apiLogout();
    window.location.replace(PAGINA_LOGIN);
  } catch (error) {
    toast(error.message, true);
  }
}

/* ---------------- Dados da página ---------------- */

async function carregarAtendimentos() {
  try {
    await sessao;
    atendimentos = await apiListarAtendimentos();
    return atendimentos;
  } catch (error) {
    avisarErro('Não foi possível carregar os atendimentos', error);
    throw error;
  }
}

// Troca na lista local o atendimento devolvido pela API (ou o inclui no topo, se for novo).
function guardarAtendimento(atualizado) {
  const indice = atendimentos.findIndex((a) => a.id === atualizado.id);
  if (indice >= 0) atendimentos[indice] = atualizado;
  else atendimentos.unshift(atualizado);
}

const buscarAtendimentoLocal = (id) => atendimentos.find((a) => a.id === id);

// O select de profissional só exibe quem está logado: o servidor usa sempre o id da sessão.
async function mostrarProfissionalDaSessao(selectId) {
  const select = document.getElementById(selectId);
  const usuario = await sessao;
  const opcao = document.createElement('option');
  opcao.value = usuario.id_profissional;
  opcao.textContent = `${usuario.nome_completo} — ${usuario.cargo}`;
  select.replaceChildren(opcao);
  select.value = String(usuario.id_profissional);
  select.disabled = true;
}

/* ---------------- Constantes de exibição ---------------- */

const MANCHESTER_ORDEM = { vermelho: 1, laranja: 2, amarelo: 3, verde: 4, azul: 5 };
const MANCHESTER_LABEL = {
  vermelho: 'Vermelho', laranja: 'Laranja', amarelo: 'Amarelo', verde: 'Verde', azul: 'Azul'
};
const STATUS_LABEL = {
  'aguardando-recepcao': 'Aguardando Recepção',
  'aguardando-triagem': 'Aguardando Triagem',
  'aguardando-medico': 'Aguardando Médico',
  'em-atendimento': 'Em Atendimento',
  'em-observacao': 'Em Observação',
  'confirmado': 'Alta médica',
  'cancelado': 'Cancelado'
};

/* ---------------- Interface ---------------- */

// Um único listener por tabela: o botão clicado diz a ação (data-acao) e o atendimento (data-id).
function aoClicarAcao(container, acoes) {
  container.addEventListener('click', (evento) => {
    const botao = evento.target.closest('button[data-acao]');
    if (botao && acoes[botao.dataset.acao]) acoes[botao.dataset.acao](botao.dataset.id);
  });
}

function mostrar(elemento, visivel) {
  elemento.hidden = !visivel;
}

function seloManchester(cor) {
  return `<span class="manchester ${escapeHtml(cor)}">${escapeHtml(MANCHESTER_LABEL[cor])}</span>`;
}

function toast(msg, isErr = false) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast show' + (isErr ? ' err' : '');
  setTimeout(() => { t.className = 'toast'; }, TEMPO_TOAST_MS);
}

// Mostra o erro ao usuário e registra no console (nenhum erro é engolido em silêncio).
function avisarErro(contexto, error) {
  toast(`${contexto}: ${error.message}`, true);
  console.error(contexto, error);
}

function confirmarModal(titulo, texto) {
  return new Promise((resolve) => {
    const bg = document.getElementById('modal-bg');
    const confirmar = document.getElementById('modal-confirm');
    const cancelar = document.getElementById('modal-cancel');
    document.getElementById('modal-title').textContent = titulo;
    document.getElementById('modal-text').textContent = texto;
    const anterior = document.activeElement;
    bg.classList.add('show');
    cancelar.focus();
    const aoConfirmar = () => { fechar(); resolve(true); };
    const aoCancelar = () => { fechar(); resolve(false); };
    const aoTeclar = (e) => { if (e.key === 'Escape') aoCancelar(); };
    function fechar() {
      bg.classList.remove('show');
      confirmar.removeEventListener('click', aoConfirmar);
      cancelar.removeEventListener('click', aoCancelar);
      document.removeEventListener('keydown', aoTeclar);
      if (anterior && anterior.focus) anterior.focus();
    }
    confirmar.addEventListener('click', aoConfirmar);
    cancelar.addEventListener('click', aoCancelar);
    document.addEventListener('keydown', aoTeclar);
  });
}

/* ---------------- Formatação ---------------- */

function calcularIdade(dataNasc) {
  if (!dataNasc) return '';
  // T00:00:00 = meia-noite local, para o fuso não mudar o dia.
  const nasc = new Date(dataNasc + 'T00:00:00');
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade + ' anos';
}

// Lê só AAAA-MM-DD do texto, sem converter para Date (evita mudar o dia pelo fuso).
function formatarData(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Todo texto vindo do usuário passa por aqui antes de entrar em innerHTML.
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function atualizarRelogio() {
  const el = document.getElementById('relogio');
  if (el) el.textContent = new Date().toLocaleString('pt-BR');
}
setInterval(atualizarRelogio, 1000);
atualizarRelogio();
