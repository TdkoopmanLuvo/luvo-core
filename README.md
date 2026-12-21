# luvo-core

**Make a small local language model reliable for business documents.**
The model only reads. luvo-core checks what it read against the source text, overrides it with what is literally
written there, asks the model to repair the rest, and leaves every decision to plain code. Every outcome points at
the line of the document it rests on. Nothing leaves your computer.

- **Private:** runs offline. `ollamaGenerator` refuses any AI server that is not on your own computer unless you pass `allowRemote: true`. No telemetry.
- **Small:** the library is about 70 kB. The model ([Ministral 3B](https://ollama.com/library/ministral-3)) is a one-time 3 GB download.
- **Fast:** median 4 seconds per document on a MacBook Air M4 (up to about 20 s when a repair round is needed).
- **Checkable:** every finding comes with its source line, and the model never decides anything.

## Luvo Core for Mac (free download)

**[Download Luvo-Core-Mac.zip](https://github.com/TdkoopmanLuvo/luvo-core/raw/main/app/mac/Luvo-Core-Mac.zip)** (0.9 MB, sha256 `906f16f9…3461a`).
Check an invoice against your quote, an order confirmation against your order, or answer a booking request, on your own
Mac. It also checks whether an invoice is fake (changed bank account, look-alike sender, pressure) against your own
supplier list, and whether a document hides instructions for an AI (Luvo Core Guard). Optional: a virus scan for
attachments and downloads with ClamAV (Guard Pro trial, about 190 MB extra, fetched from Cisco). After installing it needs no internet; nothing leaves your computer.

1. Unzip and double-click **Installeer Luvo Core.command** (if macOS blocks it: right-click → Open, once). It fetches
   llama.cpp (~20 MB, MIT) and Qwen2.5 1.5B Instruct (1.1 GB, Apache-2.0) once and checks both by sha256.
2. Double-click **Luvo Core.command**: your browser opens Luvo Core on 127.0.0.1.
3. **Verwijder Luvo Core.command** removes everything.

Needs Apple silicon (M1 or newer) and 2 GB free; uses about 1.1 GB, which does not grow (no documents, no logs kept).
Measured on a MacBook Air M4 with documents it had never seen: order confirmations 20/20, booking requests 20/21;
when the model has to read, about 1 second.

## Measured on documents it had never seen

Code draws the facts (an order and what the supplier confirms, or a customer's booking), and another local model
(Qwen 2.5 7B) writes the document in its own words and layout. The right answer comes from the drawn facts. Nothing
in luvo-core was changed after these runs. Reader: Ministral 3B, offline on a MacBook Air M4.

| Task | Model does it all ("chatbot way") | luvo-core |
|---|---|---|
| Supplier order confirmation vs purchase order (19 documents) | 0/19 (1/19 on a rerun) | 18/19 (both runs) |
| Customer booking request for a suitcase rental (17 messages) | 2/17 (both runs) | 15/17 (both runs) |

Same sets read by `luvo-core:0.1` (Qwen 2.5 7B with a system prompt, the model that already runs Luvo's game
server): order confirmations chatbot way 3/19, luvo-core 19/19; booking requests 4/17 vs 15/17. Note that Qwen 2.5 7B
also wrote these documents, which may make them easier for it to read.

"Right" means exactly the right differences or decision: nothing missed, nothing invented. The chatbot way invented
differences in almost every document, also in documents that matched exactly.

**What is not proven yet:** every test document was written by a model, not by a real supplier or customer. The
misses are listed in `proof/data` and in the results files `npm run proof` writes.

## Run it yourself

Needs a Mac or PC with [Ollama](https://ollama.com) and Node 20 or newer.

```sh
ollama pull ministral-3:3b
git clone https://github.com/TdkoopmanLuvo/luvo-core && cd luvo-core
npm ci
npm test          # unit tests, no model needed
npm run proof     # the two measurements above, on the saved document sets (about 5 minutes on a MacBook Air M4)
npm run demo      # a page on http://127.0.0.1:4789: chatbot way next to luvo-core (Dutch)
```

To draw new document sets, delete `proof/data/orders-1.json` (or set `HO_SEED`) and `ollama pull qwen2.5:7b` for
the writer.

## Use it

```ts
import { ollamaGenerator, runReliable } from "./src/luvo-core";
import { ConfirmationSchema, READ_PROMPT, compareWithOrder, evidence, orderCheckTask } from "./src/luvo-core/order-check/task";

const read = ollamaGenerator({ model: "ministral-3:3b", schema: ConfirmationSchema, system: () => READ_PROMPT, user: (i) => i.confirmationText });
const result = await runReliable(orderCheckTask, read, { order, confirmationText });
if (result.ok) {
  for (const f of compareWithOrder(order, result.spec)) console.log(f.kind, evidence(f, result.spec, confirmationText));
}
```

## Make your own task

A task is four small functions: `parse` (validate the model's JSON with zod), `align` (overwrite what the source
states plainly, without a model call), `checks` (problems such as a number that is not in the source,
`isGroundedNumber`, sent back for repair) and `missing` (what to ask a person for). `runReliable(task, generate,
input)` runs generate → parse → align → checks → repair. See `src/luvo-core/order-check` and `src/luvo-core/booking`.

## License

Free for noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). For use in a business,
mail info@getluvo.nl. Models are not included; see [NOTICE.md](NOTICE.md).

Made by [Luvo](https://getluvo.nl) in the Netherlands.
