# Lean 4 verification for `neuralese-pocket-lab`

Kernel-only Lean 4 model contribution (182-theorem suite snapshot) for the algebraic core of this repository.
Mirror/audit: https://github.com/song-nguyet/neuralese-lean-verify

## Run
```sh
cd lean
lake build
```

No `sorry`, no custom axiom, no native evaluation axiom; expected axioms are only `propext`, `Classical.choice`, `Quot.sound`.

## Key theorem names
vecV02_valid, vecV03_valid, vecV04_valid, x25519_rfc7748_vector1, x25519_rfc7748_dh, x25519_low_order_zero, x25519_alice_public, x25519_bob_public

## Scope
Reduced algebraic model; not a proof of equivalence to the full implementation or empirical claims. See AUDIT.md in neuralese-lean-verify.
