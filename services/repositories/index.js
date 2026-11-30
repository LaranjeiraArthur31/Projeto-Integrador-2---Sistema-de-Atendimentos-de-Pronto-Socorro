// Junta os repositórios num objeto só, que é o que o app recebe. Nos testes esse
// objeto é trocado por um falso, sem banco.
import { criarAtendimentoRepository } from './atendimentoRepository.js';
import { criarProfissionalRepository } from './profissionalRepository.js';

export function criarRepositorios(pool) {
  return {
    ...criarProfissionalRepository(pool),
    ...criarAtendimentoRepository(pool),
    async verificarConexao() {
      await pool.query('SELECT 1');
    }
  };
}
