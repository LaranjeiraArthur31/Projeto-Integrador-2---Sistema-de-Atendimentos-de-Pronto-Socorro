// Tratamento de erros num lugar só: toda rota e middleware que falha chega aqui
// (Express 5 repassa sozinho o erro de funções async) e vira {erro: mensagem}.
import { ErroHttp } from '../utils/erros.js';
import { MSG_REGISTRO } from '../utils/constantes.js';

// Códigos de erro do PostgreSQL que viram resposta 409 ou 400.
// 23001 é o RESTRICT do PostgreSQL 18 (versões antigas usam 23503).
const CONFLITO_PG = ['23505', '23503', '23001'];
const DADO_INVALIDO_PG = ['23502', '23514', '22P02', '22001', '22003', '22007', '22008'];

// Restrições do banco com mensagem própria para o usuário.
function erroDeRestricao(erro) {
  if (erro.code === '23505' && erro.constraint === 'ux_profissional_cargo_registro') {
    return [409, 'Este registro no conselho (CRM/COREN) já está cadastrado para este cargo'];
  }
  if (erro.code === '23505' && erro.constraint === 'paciente_cpf_key') {
    return [409, 'Este CPF já está cadastrado para outro paciente'];
  }
  if (erro.code === '23514' && erro.constraint === 'profissional_registro_obrigatorio_chk') {
    return [400, MSG_REGISTRO];
  }
  if (CONFLITO_PG.includes(erro.code)) return [409, 'O registro viola uma restrição de unicidade ou relacionamento'];
  if (DADO_INVALIDO_PG.includes(erro.code)) return [400, 'Dados inválidos ou campos obrigatórios ausentes'];
  return null;
}

function statusEMensagem(erro) {
  if (erro instanceof SyntaxError && 'body' in erro) return [400, 'JSON inválido'];
  if (erro.type === 'entity.too.large') return [413, 'Corpo da requisição muito grande'];
  if (erro instanceof ErroHttp) return [erro.status, erro.message];
  // Erro comum marcado com code (ex.: vindo de outra biblioteca ou de testes).
  if (erro.code === 'INVALID_DATA') return [400, erro.message];
  if (erro.code === 'FORBIDDEN') return [403, erro.message];
  return erroDeRestricao(erro);
}

// Os 4 parâmetros são obrigatórios: é assim que o Express reconhece o tratador de erros.
// eslint-disable-next-line no-unused-vars
export function tratarErros(erro, _req, res, _next) {
  const resposta = statusEMensagem(erro);
  if (resposta) return res.status(resposta[0]).json({ erro: resposta[1] });
  console.error('Falha na API:', erro);
  res.status(500).json({ erro: 'Falha ao acessar os dados do sistema' });
}
