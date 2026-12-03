#!/usr/bin/env python3
"""Locale parity check: all 4 locales must have identical key sets and array lengths."""
import json

locales = {}
for loc in ['en', 'es', 'hi', 'gu']:
    with open(f'public/locales/{loc}/translation.json', encoding='utf-8') as f:
        locales[loc] = json.load(f)

def keyset(o, prefix=''):
    keys = set()
    if isinstance(o, dict):
        for k, v in o.items():
            keys |= keyset(v, f'{prefix}/{k}')
    elif isinstance(o, list):
        keys.add(f'{prefix}#[{len(o)}]')
    else:
        keys.add(prefix)
    return keys

base = keyset(locales['en'])
ok = True
for loc in ['es', 'hi', 'gu']:
    other = keyset(locales[loc])
    if other != base:
        ok = False
        print(f'{loc}: MISSING {sorted(base - other)}')
        print(f'{loc}: EXTRA   {sorted(other - base)}')
print('PARITY OK' if ok else 'PARITY FAILED')
raise SystemExit(0 if ok else 1)
