# KindleOS models

The language models that [KindleOS](https://github.com/AndryTheBeast/KindleOS) can download to run **on the Kindle itself**, on a branch of their own.
On the Kindle: **Settings › AI assistants › This Kindle › Get a model**. `models.json` is the list it reads. This comes with KindleOS 0.3.0, which is not released yet.

| Model | What for | Size | Made from | Licence |
|---|---|---|---|---|
| `smollm2-135m.ktm` | Writes short answers, in English | 136 MB | [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) by Hugging Face | [Apache 2.0](LICENSE-APACHE-2.0) |

The model is Hugging Face's work. **What was changed:** its weights were rounded to 8 bits each, and they were put into one file with its tokenizer, in a form that an old Kindle can read from its storage (`kernel/cmd/tinypack` in KindleOS). Nothing was trained further. Hugging Face has nothing to do with KindleOS.

It is a very small model, and often wrong. KindleOS asks it for a few short sentences at a time.

## The parts

GitHub takes no file of over 100 MB, so the model lies here in three parts. KindleOS joins them and checks the whole. By hand:

```sh
cat smollm2-135m.ktm.1 smollm2-135m.ktm.2 smollm2-135m.ktm.3 > smollm2-135m.ktm
sha256sum smollm2-135m.ktm   # a2f2575442255945efa30fbdd3feb417c951dd10fb3cec2f1dbc854f1c641bdf
```
