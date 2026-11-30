// Validações de entrada do servidor. Funções puras: recebem os dados, conferem
// formato e regras, e devolvem os valores já normalizados (ou lançam erro 400/403).
import { dadosInvalidos, proibido } from './erros.js';
import { CARGOS, CLASSIFICACOES_MANCHESTER, MSG_REGISTRO, PAGINA_INICIAL_POR_CARGO } from './constantes.js';
import { validarSenha } from './senha.js';

const IDADE_MAXIMA = 130;
const TEMPERATURA_MIN = 25;
const TEMPERATURA_MAX = 45;
const BPM_MIN = 20;
const BPM_MAX = 250;
const CARGOS_COM_REGISTRO = ['Medico', 'Enfermeiro'];
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CAMPOS_PACIENTE = ['nome', 'cpf', 'rg', 'mae', 'pai', 'nascimento', 'sexo', 'telefone', 'endereco'];
const OBRIGATORIOS_PACIENTE = ['nome_completo', 'cpf', 'rg', 'nome_mae', 'data_nascimento', 'sexo'];
const CAMPOS_CADASTRO = ['nome_completo', 'cpf', 'cargo', 'registro_conselho', 'especialidade', 'email', 'senha'];
const OBRIGATORIOS_CADASTRO = ['nome_completo', 'cpf', 'cargo', 'email', 'senha'];
const CAMPOS_DE_NOME = ['nome_completo', 'nome_mae', 'nome_pai'];

// Campos do corpo do PUT/POST /atendimentos que cada cargo pode enviar.
const CAMPOS_POR_CARGO = {
  Recepcionista: CAMPOS_PACIENTE,
  Enfermeiro: ['triagem', 'status'],
  Medico: ['medico', 'status']
};

const vazio = (valor) => valor === undefined || valor === null || String(valor).trim() === '';
const ehObjeto = (valor) => Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);

// ---------- Regras genéricas ----------

// Campo de texto só aceita texto (o pg gravaria 123 como "123" e ["Ana"] como "{Ana}").
// O CPF fica de fora porque normalizarCpf já o recusa, com mensagem própria.
function exigirTexto(dados) {
  const invalido = Object.keys(dados).find((campo) => campo !== 'cpf' && typeof (dados[campo] ?? '') !== 'string');
  if (invalido) throw dadosInvalidos(`Valor inválido para ${invalido}`);
}

function exigirCampos(dados, obrigatorios) {
  const faltando = obrigatorios.find((campo) => vazio(dados[campo]));
  if (faltando) throw dadosInvalidos(`Campo obrigatório: ${faltando}`);
}

function exigirOpcao(campo, valor, opcoes) {
  if (!opcoes.includes(valor)) throw dadosInvalidos(`Valor inválido para ${campo}`);
}

// Nome de pessoa não tem número. /\d/ quer dizer "qualquer dígito de 0 a 9".
function recusarNumerosEmNomes(dados) {
  const invalido = CAMPOS_DE_NOME.find((campo) => /\d/.test(dados[campo] ?? ''));
  if (invalido) throw dadosInvalidos(`Valor inválido para ${invalido}: nome não pode ter números`);
}

// ---------- Paciente ----------

function dataLocal(data) {
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${mes}-${dia}`;
}

// Recusa nascimento no futuro ou há mais de 130 anos. Datas mal formatadas seguem
// para o banco, que já as recusa com 400.
export function validarNascimento(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor.trim())) return;
  const nascimento = valor.trim();
  const agora = new Date();
  // "Hoje" no fuso do servidor ou em UTC (o que for mais tarde), para não recusar
  // um recém-nascido perto da meia-noite.
  const hoje = [dataLocal(agora), agora.toISOString().slice(0, 10)].sort()[1];
  if (nascimento > hoje) throw dadosInvalidos('Data de nascimento não pode estar no futuro');
  const limite = new Date(agora);
  limite.setFullYear(limite.getFullYear() - IDADE_MAXIMA);
  if (nascimento < dataLocal(limite)) {
    throw dadosInvalidos(`Data de nascimento inválida: a idade não pode passar de ${IDADE_MAXIMA} anos`);
  }
}

// CPF: confere só o formato (11 dígitos, com ou sem máscara), sem os dígitos
// verificadores. Devolve sempre com máscara, para "12345678900" e "123.456.789-00"
// serem o mesmo paciente no ON CONFLICT (cpf).
export function normalizarCpf(valor) {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  if (!/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(texto)) {
    throw dadosInvalidos('CPF inválido: informe 11 dígitos, com ou sem máscara (ex.: 123.456.789-00)');
  }
  const d = texto.replace(/\D/g, '');
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

// Converte os nomes da tela (nome, mae...) para as colunas da tabela paciente.
export function pacienteParaColunas(dados) {
  return {
    nome_completo: dados.nome, cpf: dados.cpf, rg: dados.rg, nome_mae: dados.mae,
    nome_pai: dados.pai ?? null, data_nascimento: dados.nascimento, sexo: dados.sexo,
    telefone: dados.telefone ?? null, endereco: dados.endereco ?? null
  };
}

// Valida o paciente completo (colunas do banco). Nascimento e CPF só têm o formato
// conferido quando vieram nesta requisição: dado antigo não trava a edição.
export function validarPaciente(paciente, enviados) {
  exigirTexto(paciente);
  exigirCampos(paciente, OBRIGATORIOS_PACIENTE);
  recusarNumerosEmNomes(paciente);
  exigirOpcao('sexo', paciente.sexo, ['M', 'F']);
  if (Object.hasOwn(enviados, 'nascimento')) validarNascimento(paciente.data_nascimento);
  if (!Object.hasOwn(enviados, 'cpf')) return paciente;
  return { ...paciente, cpf: normalizarCpf(paciente.cpf) };
}

// ---------- Triagem ----------

// Aceita "36.5", "36,5" ou número; respeita o limite da coluna DECIMAL(4,2).
export function converterTemperatura(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const texto = ['string', 'number'].includes(typeof valor) ? String(valor).trim().replace(',', '.') : '';
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(texto)) {
    throw dadosInvalidos('Temperatura inválida: informe um número em °C, por exemplo 36,5');
  }
  const temperatura = Number(texto);
  if (temperatura < TEMPERATURA_MIN || temperatura > TEMPERATURA_MAX) {
    throw dadosInvalidos(`Temperatura fora da faixa aceita: informe um valor entre ${TEMPERATURA_MIN} e ${TEMPERATURA_MAX} °C`);
  }
  return temperatura;
}

// Frequência cardíaca: número inteiro (ou texto só com dígitos) entre 20 e 250 bpm.
export function converterBatimentos(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const texto = ['string', 'number'].includes(typeof valor) ? String(valor).trim() : '';
  if (!/^\d{1,3}$/.test(texto) || Number(texto) < BPM_MIN || Number(texto) > BPM_MAX) {
    throw dadosInvalidos(`Batimentos cardíacos inválidos: informe um número inteiro entre ${BPM_MIN} e ${BPM_MAX} bpm`);
  }
  return Number(texto);
}

// Pressão arterial no formato "120/80", com "mmHg" opcional ("120/80 mmHg").
export function validarPressao(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const texto = typeof valor === 'string' ? valor.trim() : '';
  if (!/^\d{2,3}\/\d{2,3}( ?mmHg)?$/i.test(texto)) {
    throw dadosInvalidos('Pressão arterial inválida: use o formato 120/80 ou 120/80 mmHg');
  }
  return texto;
}

// Converte a triagem da tela para as colunas da tabela triagem, validando cada campo.
export function validarTriagem(triagem) {
  const colunas = {
    pressao_arterial: validarPressao(triagem.pa),
    temperatura: converterTemperatura(triagem.temp),
    frequencia_cardiaca: converterBatimentos(triagem.bpm),
    queixa_principal: triagem.queixas,
    classificacao_manchester: typeof triagem.classificacao === 'string'
      ? triagem.classificacao.toUpperCase() : triagem.classificacao
  };
  exigirTexto({ queixa_principal: colunas.queixa_principal });
  exigirCampos(colunas, ['queixa_principal', 'classificacao_manchester']);
  exigirOpcao('classificacao_manchester', colunas.classificacao_manchester, CLASSIFICACOES_MANCHESTER);
  return colunas;
}

// ---------- Consulta médica ----------

// Os três campos são texto e podem faltar; a exigência de medicações na alta está em
// regrasAtendimento.
export function validarConsulta({ medicacoes = null, diagnostico = null, observacoes = null }) {
  const colunas = { medicacoes, diagnostico, observacoes };
  exigirTexto(colunas);
  return colunas;
}

// ---------- Corpo do /atendimentos ----------

// Cada cargo só envia os próprios campos: a recepção não mexe na triagem e a
// enfermagem não dá alta, mesmo montando a requisição na mão.
export function dadosPermitidosPorCargo(corpo, cargo) {
  if (!ehObjeto(corpo)) throw dadosInvalidos('Envie os dados do atendimento em JSON (um objeto)');
  const permitidos = CAMPOS_POR_CARGO[cargo];
  if (Object.keys(corpo).some((campo) => !permitidos.includes(campo))) {
    throw proibido('Campos não permitidos para seu cargo');
  }
  for (const campo of ['triagem', 'medico']) {
    if (Object.hasOwn(corpo, campo) && !ehObjeto(corpo[campo])) throw dadosInvalidos('Dados clínicos inválidos');
  }
  return { ...corpo };
}

// ---------- Profissional ----------

// Registro no conselho (CRM/COREN): sem espaços nas pontas e em maiúsculas, para
// " crm1" e "CRM1" serem o mesmo registro. Vazio vira NULL.
function normalizarRegistro(valor) {
  const texto = valor === undefined || valor === null ? '' : String(valor).trim().toUpperCase();
  return texto || null;
}

// Confere o corpo do cadastro e devolve só as colunas aceitas, já normalizadas.
export function validarCadastroProfissional(corpo) {
  if (!ehObjeto(corpo) || typeof corpo.email !== 'string' || !EMAIL_VALIDO.test(corpo.email.trim()) ||
      !Object.hasOwn(PAGINA_INICIAL_POR_CARGO, corpo.cargo)) {
    throw dadosInvalidos('Informe um email válido e selecione um cargo');
  }
  const dados = Object.fromEntries(CAMPOS_CADASTRO.filter((campo) => Object.hasOwn(corpo, campo))
    .map((campo) => [campo, corpo[campo]]));
  exigirTexto(dados);
  exigirCampos(dados, OBRIGATORIOS_CADASTRO);
  recusarNumerosEmNomes(dados);
  exigirOpcao('cargo', dados.cargo, CARGOS);
  dados.cpf = normalizarCpf(dados.cpf);
  if (Object.hasOwn(dados, 'registro_conselho')) dados.registro_conselho = normalizarRegistro(dados.registro_conselho);
  if (CARGOS_COM_REGISTRO.includes(dados.cargo) && !dados.registro_conselho) throw dadosInvalidos(MSG_REGISTRO);
  validarSenha(dados.senha);
  dados.email = dados.email.trim().toLowerCase();
  return dados;
}
