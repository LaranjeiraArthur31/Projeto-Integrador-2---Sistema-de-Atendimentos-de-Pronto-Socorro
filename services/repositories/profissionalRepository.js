// Acesso à tabela profissional: login, busca do usuário da sessão e cadastro.
// Nenhuma consulta devolve a coluna senha.
import { conferirSenha, gerarHashSenha, senhaJaTemHash } from '../utils/senha.js';
import { dadosInvalidos } from '../utils/erros.js';
import { PERFIL_POR_CARGO } from '../utils/constantes.js';

const COLUNAS_PUBLICAS = `id_profissional, nome_completo, cpf, cargo, registro_conselho,
  especialidade, email, ativo`;

export function criarProfissionalRepository(pool) {
  async function buscarProfissionalPorId(id) {
    const { rows } = await pool.query(
      `SELECT ${COLUNAS_PUBLICAS} FROM profissional WHERE id_profissional = $1`, [id]
    );
    return rows[0] || null;
  }

  // Devolve o profissional ativo com email e senha corretos, ou null.
  async function autenticar(email, senha) {
    if (typeof email !== 'string' || typeof senha !== 'string' || senha.length > 128) return null;
    const { rows } = await pool.query(
      'SELECT id_profissional, senha FROM profissional WHERE LOWER(email) = $1 AND ativo = TRUE',
      [email.trim().toLowerCase()]
    );
    const encontrado = rows[0];
    if (!encontrado || !await conferirSenha(senha, encontrado.senha)) return null;
    if (!senhaJaTemHash(encontrado.senha)) await trocarSenhaLegadaPorHash(encontrado, senha);
    return buscarProfissionalPorId(encontrado.id_profissional);
  }

  // Senha em texto puro (dados de demonstração) vira hash no primeiro login.
  // O "AND senha = $3" evita sobrescrever se outro login já fez a troca.
  async function trocarSenhaLegadaPorHash(profissional, senha) {
    const hash = await gerarHashSenha(senha, { legado: true });
    await pool.query('UPDATE profissional SET senha = $1 WHERE id_profissional = $2 AND senha = $3',
      [hash, profissional.id_profissional, profissional.senha]);
  }

  // Recebe os dados já validados (utils/validacoes.js) e grava a senha como hash.
  async function cadastrarProfissional(dados) {
    const registro = { ...dados, senha: await gerarHashSenha(dados.senha), ativo: true };
    const colunas = Object.keys(registro);
    const { rows } = await pool.query(
      `INSERT INTO profissional (${colunas.join(', ')})
       VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')})
       RETURNING ${COLUNAS_PUBLICAS}`,
      Object.values(registro)
    );
    return rows[0];
  }

  return { autenticar, buscarProfissionalPorId, cadastrarProfissional };
}

// Confere, dentro da transação, que o id (vindo da sessão) é de um profissional
// ativo do cargo esperado. Sem id, usa o primeiro ativo do cargo.
export async function idProfissionalAtivo(cliente, id, cargo) {
  const temId = id !== undefined && id !== null && id !== '';
  const { rows } = await cliente.query(`
    SELECT id_profissional FROM profissional
     WHERE ativo = TRUE AND cargo = $1 ${temId ? 'AND id_profissional = $2' : ''}
     ORDER BY id_profissional LIMIT 1
  `, temId ? [cargo, id] : [cargo]);
  if (rows.length) return rows[0].id_profissional;
  const perfil = PERFIL_POR_CARGO[cargo];
  throw dadosInvalidos(temId
    ? `Selecione um profissional ativo com perfil "${perfil}"`
    : `Cadastre um profissional ativo com perfil "${perfil}" antes de continuar`);
}
