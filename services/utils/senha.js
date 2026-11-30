// Hash de senha com scrypt e salt aleatório, gravado como "scrypt$salt$hash".
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { dadosInvalidos } from './erros.js';

const scrypt = promisify(scryptCallback);
const TAMANHO_CHAVE = 64;
const SENHA_MIN = 8;
const SENHA_MAX = 128;
const PREFIXO_HASH = 'scrypt$';

export function validarSenha(senha, { legado = false } = {}) {
  // Senhas legadas (dados de demonstração, "123456") só passam na troca pelo hash.
  if (typeof senha !== 'string' || senha.length < (legado ? 1 : SENHA_MIN) || senha.length > SENHA_MAX) {
    throw dadosInvalidos(`A senha deve ter entre ${SENHA_MIN} e ${SENHA_MAX} caracteres`);
  }
}

export async function gerarHashSenha(senha, opcoes) {
  validarSenha(senha, opcoes);
  const salt = randomBytes(16).toString('hex');
  const chave = await scrypt(senha, salt, TAMANHO_CHAVE);
  return `${PREFIXO_HASH}${salt}$${chave.toString('hex')}`;
}

export const senhaJaTemHash = (guardada) => guardada.startsWith(PREFIXO_HASH);

export async function conferirSenha(senha, guardada) {
  if (typeof senha !== 'string' || senha.length > SENHA_MAX || typeof guardada !== 'string') return false;
  if (!senhaJaTemHash(guardada)) {
    // Senha em texto puro dos dados de demonstração; o login troca por hash.
    const informada = Buffer.from(senha);
    const esperada = Buffer.from(guardada);
    return informada.length === esperada.length && timingSafeEqual(informada, esperada);
  }
  const [, salt, hash] = guardada.split('$');
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(hash)) return false;
  const chave = await scrypt(senha, salt, TAMANHO_CHAVE);
  // Comparação em tempo constante: não revela quantos bytes coincidem.
  return timingSafeEqual(chave, Buffer.from(hash, 'hex'));
}
