# luvo-core

Make a small local language model reliable for business documents. The model only **reads**; luvo-core checks what it
read against the source text, corrects it from what is literally written there, asks the model to repair the rest,
and leaves every decision to plain code. Nothing leaves the computer.

## Why

Asked to do the whole job ("compare this confirmation with our order", "can this customer book?"), a small model
invents differences, drops dates and gets years wrong. Split the job and it becomes dependable:

| Task (Ministral 3B, offline on a laptop) | Model does it all | With luvo-core |
|---|---|---|
| Order confirmation vs purchase order, unseen: written by another model (Qwen 2.5 7B) | 0/19 | 18/19 |
| Order confirmation vs purchase order (13 documents × 2) | 2/26 | 26/26 |
| Customer booking request, unseen messages written by another model | 2/17 | 15/17 |
| Game from a one-line idea (47 checks) | 20/47 | 44/47 |

All figures are measured on invented documents; the scripts are in `export/` and run on any Mac with Ollama.

## Use

```ts
import { z } from "zod";
import { ollamaGenerator, runReliable } from "@/luvo-core";
import { ConfirmationSchema, READ_PROMPT, compareWithOrder, orderCheckTask } from "@/luvo-core/order-check/task";

const read = ollamaGenerator({ model: "ministral-3:3b", schema: ConfirmationSchema, system: () => READ_PROMPT, user: (i) => i.confirmationText });
const result = await runReliable(orderCheckTask, read, { order, confirmationText });
if (result.ok) console.log(compareWithOrder(order, result.spec)); // price, qty, missing_line, extra_line, late, total_mismatch
```

`ollamaGenerator` talks only to Ollama on this computer unless you pass `allowRemote: true`.

## Make your own task

A task is four small functions:

- `parse(raw)`: validate the model's JSON (zod).
- `align(spec, input)`: overwrite what the source states plainly (dates, postcodes, delivery lines). No model call.
- `checks`: list problems, such as a number that is not in the source text (`isGroundedNumber`), sent back for repair.
- `missing(spec)`: what to ask a person for.

`runReliable(task, generate, input, { maxRepairs })` runs generate → parse → align → checks → repair. `{ bare: true }`
returns the model's reading unchanged, for measuring.

## Included tasks

- `order-check/`: supplier order confirmation against a purchase order.
- `booking/`: a customer's message to a rental, with the reply written by code.

Contact: info@getluvo.nl
