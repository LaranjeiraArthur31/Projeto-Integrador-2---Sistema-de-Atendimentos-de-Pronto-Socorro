// Limita login e cadastro por IP, para dificultar adivinhar senhas na força bruta.
import { ErroHttp } from '../utils/erros.js';

const MAXIMO_TENTATIVAS = 30;
const JANELA_MS = 15 * 60 * 1000;

export function criarLimiteTentativas() {
  const tentativas = new Map();

  function apagarVencidas() {
    const agora = Date.now();
    for (const [ip, registro] of tentativas) if (registro.expira <= agora) tentativas.delete(ip);
  }

  return function limitarTentativas(req, res, next) {
    apagarVencidas();
    const registro = tentativas.get(req.ip) || { quantidade: 0, expira: Date.now() + JANELA_MS };
    registro.quantidade++;
    tentativas.set(req.ip, registro);
    if (registro.quantidade > MAXIMO_TENTATIVAS) {
      res.set('Retry-After', String(Math.ceil((registro.expira - Date.now()) / 1000)));
      return next(new ErroHttp(429, 'Muitas tentativas. Tente novamente em alguns minutos.'));
    }
    next();
  };
}
