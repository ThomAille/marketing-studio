"""Fait dire des phrases à VoxCPM2 (openbmb/VoxCPM2), sans autre app : lancé par Marketing Studio.

    uv run python speak.py job.json

job.json :
    {"steps": 10, "cfg": 2.0,
     "lines": [{"text": "…", "out": "/chemin/phrase.wav",
                "description": "voix décrite (création d'une voix)",
                "ref_wav": "/chemin/voix.wav", "ref_text": "ce que dit voix.wav",
                "seed": 7}]}

Une ligne a soit une description (voix inventée d'après elle), soit une voix de référence (la voix
gardée, que le modèle continue). Le modèle est chargé une fois pour toutes les phrases. Chaque phrase
finie écrit une ligne JSON sur la sortie : {"done": i, "of": n, "seconds": durée}.
"""

import json
import os
import sys


def kwargs(line: dict) -> dict:
    """Les trois façons de faire parler VoxCPM2 2.0.3, comme le fait sa démo."""
    text = line["text"].strip()
    description = " ".join((line.get("description") or "").replace("(", " ").replace(")", " ").split())
    ref = line.get("ref_wav") or None
    ref_text = (line.get("ref_text") or "").strip()
    continuation = bool(ref and ref_text and not description)
    return {
        "text": f"({description}){text}" if description and not ref else text,
        "reference_wav_path": ref,
        "prompt_wav_path": ref if continuation else None,
        "prompt_text": ref_text if continuation else None,
        # Sans plafond, une phrase courte peut tourner plusieurs minutes.
        "max_len": min(4096, max(256, len(text) * 6)),
        "retry_badcase": False,
        "retry_badcase_max_times": 1,
    }


def main() -> int:
    with open(sys.argv[1], encoding="utf-8") as f:
        job = json.load(f)
    lines = job["lines"]
    if not lines:
        return 0

    import numpy as np
    import soundfile as sf
    import torch
    from voxcpm import VoxCPM

    model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False, optimize=False)
    rate = next(
        (r for r in (getattr(model, "sample_rate", None), getattr(getattr(model, "tts_model", None), "sample_rate", None)) if isinstance(r, int) and r > 0),
        48000,
    )
    for i, line in enumerate(lines):
        if line.get("seed") is not None:
            torch.manual_seed(int(line["seed"]))
        wav = model.generate(**kwargs(line), cfg_value=float(job.get("cfg", 2.0)), inference_timesteps=int(job.get("steps", 10)))
        audio = np.asarray(wav.detach().cpu() if hasattr(wav, "detach") else wav, dtype=np.float32).reshape(-1)
        out = line["out"]
        tmp = out + ".part"
        sf.write(tmp, audio, rate, subtype="PCM_16", format="WAV")
        os.replace(tmp, out)
        print(json.dumps({"done": i + 1, "of": len(lines), "seconds": round(len(audio) / rate, 2)}), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
