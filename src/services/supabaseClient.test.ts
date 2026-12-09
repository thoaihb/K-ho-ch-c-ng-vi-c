import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  SUPABASE_DISCONNECTED_STORAGE_KEY,
  SUPABASE_STORAGE_KEYS,
  disconnectSupabase,
  getSupabaseConfig,
  isCustomSupabaseOverride,
  isSupabaseConfigured,
  isSupabaseDisconnected,
  isUsingDefaultSupabaseConfig,
  resolveSupabaseConfig,
  restoreDefaultSupabaseConfig,
  setSupabaseConfig,
} from './supabaseClient';
import {
  DEFAULT_SUPABASE_ANON_KEY as SYNC_DEFAULT_KEY,
  DEFAULT_SUPABASE_URL as SYNC_DEFAULT_URL,
} from './supabaseSync';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    get length() {
      return map.size;
    },
  };
}

test('hardcoded Supabase defaults are exported from both supabaseClient and supabaseSync', () => {
  assert.equal(DEFAULT_SUPABASE_URL, 'https://rwoqokaoxkqvxznrnriq.supabase.co');
  assert.equal(
    DEFAULT_SUPABASE_ANON_KEY,
    'sb_publishable_tlcrkCfJFay7FFHSuMJWMg_c_scoA1f'
  );
  assert.equal(SYNC_DEFAULT_URL, DEFAULT_SUPABASE_URL);
  assert.equal(SYNC_DEFAULT_KEY, DEFAULT_SUPABASE_ANON_KEY);
});

test('resolveSupabaseConfig falls back to hardcoded defaults on a fresh browser without localStorage or env', () => {
  const emptyStorage = createMemoryStorage();
  const status = resolveSupabaseConfig(emptyStorage, {});
  assert.equal(status.url, DEFAULT_SUPABASE_URL);
  assert.equal(status.anonKey, DEFAULT_SUPABASE_ANON_KEY);
  assert.equal(status.source, 'default');
  assert.equal(status.isDefault, true);
  assert.equal(status.isCustom, false);
  assert.equal(status.isDisconnected, false);
});

test('resolveSupabaseConfig prioritizes custom localStorage config over env and hardcoded defaults', () => {
  const customStorage = createMemoryStorage({
    VITE_SUPABASE_URL: 'https://custom-project.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'sb_publishable_custom_key_123',
  });
  const status = resolveSupabaseConfig(customStorage, {
    VITE_SUPABASE_URL: 'https://env-project.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'env-key',
  });
  assert.equal(status.url, 'https://custom-project.supabase.co');
  assert.equal(status.anonKey, 'sb_publishable_custom_key_123');
  assert.equal(status.source, 'custom');
  assert.equal(status.isDefault, false);
  assert.equal(status.isCustom, true);
  assert.equal(status.isDisconnected, false);
});

test('resolveSupabaseConfig respects explicit disconnected flag in localStorage', () => {
  const disconnectedStorage = createMemoryStorage({
    [SUPABASE_DISCONNECTED_STORAGE_KEY]: 'true',
  });
  const status = resolveSupabaseConfig(disconnectedStorage, {});
  assert.equal(status.url, '');
  assert.equal(status.anonKey, '');
  assert.equal(status.source, 'disconnected');
  assert.equal(status.isDefault, false);
  assert.equal(status.isCustom, false);
  assert.equal(status.isDisconnected, true);
});

test('browser lifecycle: fresh boot -> custom override -> disconnect -> restore default', () => {
  const storage = createMemoryStorage();
  const dispatchedEvents: Array<{ url: string; anonKey: string }> = [];

  const mockWindow = {
    localStorage: storage,
    dispatchEvent(event: CustomEvent<{ url: string; anonKey: string }>) {
      dispatchedEvents.push(event.detail);
      return true;
    },
  };

  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = mockWindow;

  try {
    // 1. Fresh device / incognito automatically uses system defaults
    assert.equal(isSupabaseConfigured(), true);
    assert.equal(isUsingDefaultSupabaseConfig(), true);
    assert.equal(isCustomSupabaseOverride(), false);
    assert.equal(isSupabaseDisconnected(), false);
    assert.deepEqual(getSupabaseConfig(), {
      url: DEFAULT_SUPABASE_URL,
      anonKey: DEFAULT_SUPABASE_ANON_KEY,
    });

    // 2. Saving custom URL/Key overrides defaults in localStorage
    setSupabaseConfig(
      'https://other-project.supabase.co',
      'sb_publishable_other_999'
    );
    assert.equal(isSupabaseConfigured(), true);
    assert.equal(isUsingDefaultSupabaseConfig(), false);
    assert.equal(isCustomSupabaseOverride(), true);
    assert.deepEqual(getSupabaseConfig(), {
      url: 'https://other-project.supabase.co',
      anonKey: 'sb_publishable_other_999',
    });

    // 3. Disconnecting clears config and sets disconnect flag so it stays disconnected
    disconnectSupabase();
    assert.equal(isSupabaseConfigured(), false);
    assert.equal(isSupabaseDisconnected(), true);
    assert.equal(isUsingDefaultSupabaseConfig(), false);
    assert.deepEqual(getSupabaseConfig(), { url: '', anonKey: '' });
    assert.equal(storage.getItem(SUPABASE_DISCONNECTED_STORAGE_KEY), 'true');

    // 4. Restoring default reconnects immediately to the hardcoded project
    const restored = restoreDefaultSupabaseConfig();
    assert.deepEqual(restored, {
      url: DEFAULT_SUPABASE_URL,
      anonKey: DEFAULT_SUPABASE_ANON_KEY,
    });
    assert.equal(isSupabaseConfigured(), true);
    assert.equal(isUsingDefaultSupabaseConfig(), true);
    assert.equal(isCustomSupabaseOverride(), false);
    assert.equal(isSupabaseDisconnected(), false);
    assert.equal(storage.getItem(SUPABASE_DISCONNECTED_STORAGE_KEY), null);
    for (const key of SUPABASE_STORAGE_KEYS.url) {
      assert.equal(storage.getItem(key), null);
    }

    // Verify change events were emitted for custom save, disconnect, and restore
    assert.equal(dispatchedEvents.length, 3);
    assert.deepEqual(dispatchedEvents[0], {
      url: 'https://other-project.supabase.co',
      anonKey: 'sb_publishable_other_999',
    });
    assert.deepEqual(dispatchedEvents[1], { url: '', anonKey: '' });
    assert.deepEqual(dispatchedEvents[2], {
      url: DEFAULT_SUPABASE_URL,
      anonKey: DEFAULT_SUPABASE_ANON_KEY,
    });
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});
