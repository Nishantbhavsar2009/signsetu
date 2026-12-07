// The practice "starter set": letters chosen by ml/train.py using the DEV signer only
// (see metrics.starter.rule). Falls back to all letters if metrics lack it.
import metrics from "./eval/metrics.json";

const m = metrics as { starter?: { letters: string[] } };
export const STARTER_LETTERS: string[] = m.starter?.letters ?? Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
