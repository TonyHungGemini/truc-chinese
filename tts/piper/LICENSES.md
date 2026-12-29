# Piper free voice engine — sources and licenses

These files let Mầm read English with open-source neural voices right inside the browser, without using the Gemini quota.

| File | Source | License |
| --- | --- | --- |
| `ort.wasm.min.js`, `ort-wasm-simd.wasm` | [onnxruntime-web 1.18.0](https://github.com/microsoft/onnxruntime) (via jsDelivr) | MIT |
| `piper_phonemize.wasm`, `piper_phonemize.data`, `phonemize.js` | [@diffusionstudio/piper-wasm 1.0.0](https://github.com/diffusion-studio/piper-wasm) / [@mintplex-labs/piper-tts-web 1.0.5](https://github.com/Mintplex-Labs/piper-tts-web) (glue from piper-wasm, MIT; patched to detect module workers) | MIT (glue), espeak-ng GPLv3 + piper-phonemize MIT inside the wasm | 
| Voice models | [Piper voices](https://github.com/rhasspy/piper) on Hugging Face (`diffusionstudio/piper-voices`, `rhasspy/piper-voices`) | per-voice MODEL_CARD (e.g. CC BY-NC-SA 4.0, CC0, public domain); downloaded on demand, not stored in this repository |

Voice models are fetched at runtime from Hugging Face and cached in the browser under the `mam-piper-v1` Cache Storage bucket.
