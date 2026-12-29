# D-042 runtime PBR pass - blind A/B realism record

- `judge_01.json`, `judge_02.json`: verbatim outputs of two independent blind subagent judges (each read only its own contact sheet; LEFT/RIGHT were swapped per row and per judge).
- `key.json`: unblinding key, per-row before/after scores, unblinded totals, pass-2 history and honest caveats (rows 6-7 "before" frames came from the pass-2 build).
- `prompt.txt`: exact prompt given to both judges.

Result: combined mean material realism **56.2 (before) vs 56.4 (after)** on a 0-100 scale; per-row winners split; both judges describe the gain as subtle / within noise. **Status: NOT_PASSED** - this is not the 6-criterion asset gate (>=86) and no gate pass is claimed. All legacy per-asset packs in `qa/assets/<asset>/` are untouched and remain NOT_PASSED.
