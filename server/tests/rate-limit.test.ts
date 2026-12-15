import { describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { SqliteRateLimitStore } from '../src/middleware/rate-limit.js';

describe('rate limit compartilhado (SQLite)', () => {
  it('conta, decrementa e reseta por chave', () => {
    const db = createDatabase(':memory:');
    const store = new SqliteRateLimitStore(db, 'test:');
    store.init({ windowMs: 60_000 });

    expect(store.increment('ip:1').totalHits).toBe(1);
    expect(store.increment('ip:1').totalHits).toBe(2);

    store.decrement('ip:1');
    expect(store.increment('ip:1').totalHits).toBe(2);

    store.resetKey('ip:1');
    expect(store.increment('ip:1').totalHits).toBe(1);
  });

  it('compartilha contadores entre instâncias do store', () => {
    const db = createDatabase(':memory:');
    const first = new SqliteRateLimitStore(db, 'shared:');
    const second = new SqliteRateLimitStore(db, 'shared:');
    first.init({ windowMs: 60_000 });
    second.init({ windowMs: 60_000 });

    expect(first.increment('user:1').totalHits).toBe(1);
    expect(second.increment('user:1').totalHits).toBe(2);
    expect(first.increment('user:1').totalHits).toBe(3);
  });

  it('reinicia a contagem quando a janela expirou', () => {
    const db = createDatabase(':memory:');
    const store = new SqliteRateLimitStore(db, 'expire:');
    store.init({ windowMs: 1000 });

    expect(store.increment('ip:2').totalHits).toBe(1);

    db.prepare('UPDATE rate_limits SET reset_at = ? WHERE key = ?').run(
      Date.now() - 1,
      'expire:ip:2'
    );

    expect(store.increment('ip:2').totalHits).toBe(1);
  });

  it('resetAll afeta apenas o prefixo do store', () => {
    const db = createDatabase(':memory:');
    const store = new SqliteRateLimitStore(db, 'only:');
    const other = new SqliteRateLimitStore(db, 'other:');
    store.init({ windowMs: 60_000 });
    other.init({ windowMs: 60_000 });

    store.increment('a');
    store.increment('b');
    other.increment('a');

    store.resetAll();

    expect(store.increment('a').totalHits).toBe(1);
    expect(other.increment('a').totalHits).toBe(2);
  });
});
