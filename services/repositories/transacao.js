// Transação única do sistema: tudo o que roda dentro de `trabalho` é gravado
// junto (COMMIT) ou desfeito junto (ROLLBACK) se qualquer passo falhar.

export async function emTransacao(pool, trabalho) {
  // Uma transação precisa de uma conexão só; o pool.query poderia usar outra.
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabalho(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (erro) {
    await cliente.query('ROLLBACK');
    throw erro;
  } finally {
    // Devolve a conexão ao pool mesmo em caso de erro.
    cliente.release();
  }
}
