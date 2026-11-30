#!/usr/bin/env bash
# Copie le moteur WebAssembly d'onnxruntime-web dans public/ort/, pour la
# détection avancée (ner.html). Le dossier est ignoré par git.
#
# Le modèle lui-même n'est ni dans le dépôt ni servi par le site : la page
# installer-modele.html le télécharge depuis Hugging Face dans le navigateur
# de l'utilisateur (version et empreintes dans src/ner/modele.ts).
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/.." && pwd)"
# onnxruntime-web est une dépendance de @huggingface/transformers : avec pnpm,
# il se trouve à côté du paquet réel (lien symbolique résolu).
TRANSFORMERS="$(realpath "$RACINE/node_modules/@huggingface/transformers")"
ORT_DIST="$(dirname "$(dirname "$TRANSFORMERS")")/onnxruntime-web/dist"
mkdir -p "$RACINE/public/ort"
# Deux variantes : transformers.js choisit la simple pour Safari < 26.
cp "$ORT_DIST"/ort-wasm-simd-threaded.asyncify.{mjs,wasm} "$RACINE/public/ort/"
cp "$ORT_DIST"/ort-wasm-simd-threaded.{mjs,wasm} "$RACINE/public/ort/"
echo "moteur WebAssembly copié depuis $ORT_DIST"
