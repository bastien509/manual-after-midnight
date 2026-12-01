# Demo script: "Mara at midnight"

Target 2:30, hard cap 2:50. Narration is 353 words, about 2:21 at 150 words
a minute. Desktop browser, 1280×800 or larger.

**Rules:**
- No third-party logos or trademarks on screen.
- No copyrighted music: silence, or self-made ambience.
- Say "Kiro" by name for every Kiro feature shown.

## Before recording

1. **Reset the demo.** Open https://petiht.com/midnight/ and click "Load demo
   (lantern)". The demo opens at **11:00 pm (v2)**, so click the **10:00 pm /
   v1.0.0** stop before the first take.
2. **Prepare the terminal** at the repo root, with `npm run build` already
   done.
3. **Scene 7 needs a real Kiro run.** It shows Kiro's release-docs-auditor,
   which `docs/kiro-journal.md` has not recorded yet. Open
   `manual-after-midnight/` itself as the Kiro workspace and get a real
   `VERDICT` first. If that is not possible, drop scene 7 and give its 11
   seconds to scene 6. Never stage the verdict.

## Script

| Time | Scene | What is on screen | Narration (spoken words) | On-screen caption |
|---|---|---|---|---|
| 0:00–0:20 | 1. Hook | Dark room, a clock reading 11:58 pm. A plain terminal: the reader pastes `lantern glow set --illuminate --glow-radius 80` from the manual and the terminal prints `unknown flag: --illuminate`. Cut to the manual page, which looks flawless. | Eleven fifty-eight p.m. Lantern version three ships at midnight. A reader copies a command from the lantern manual, and the terminal answers: unknown flag. The manual looks perfect. The flag died a release ago, and nobody told the docs. Mara, the technical writer, has two minutes. | **11:58 pm. lantern v3 ships at midnight.** |
| 0:20–0:34 | 2. The quiet page | Web editor at **10:00 pm (v1.0.0)**: the clock, solid ink, the panel reads "The page is quiet". Drag the slider to **11:00 pm (v2.0.0)**. | This is Manual After Midnight. The clock is the release scrubber. At ten p.m., version one, the release this manual was written for, the page is quiet. Mara drags the clock to eleven: version two. | **The clock is the release scrubber.** |
| 0:34–0:51 | 3. Ghosts, and one repair | Zoom on Quick Start: `--illuminate` as a struck-through ghost with `--light-up` beside it ("renamed" pill); `--glow-radius` as a hollow red outline ("removed" pill). Panel: 19 findings. Click **"↝ Repair → --light-up"** on the first renamed finding. `--light-up` glows amber, then settles into ink; the panel shows 18 findings. | Ghosts rise at the exact characters that died. Illuminate was renamed. Its ghost stays where it was, and the new name, light-up, materializes beside it. One click repairs it, and the amber glow shows exactly what the repair wrote. | **The ghost marks the exact characters to fix.** |
| 0:51–1:03 | 4. What stays haunted | Panel item **† REMOVED --glow-radius**: "Flag --glow-radius was removed and has no replacement." There is no Repair button. Scroll to **? UNKNOWN --glwo** at line 139. | Glow-radius stays haunted. It was removed, and the release declares no replacement, so nothing is guessed. The reason is right there. And glwo? A typo. Flagged unknown. | **No declared replacement → no repair.** |
| 1:03–1:12 | 5. Midnight | Drag to **midnight (v3.0.0)**: 22 findings. In the `-qvyn` block, `--flicker` gets a dashed "deprecated" mark; its panel item offers **Repair → --effect=flicker**. The renamed `--illuminate` items still offer **Repair → --light-up**. | At midnight, version three, the chain still holds. The version-two rename is still repairable, and flicker is now deprecated, with a valid repair. | **v1 → v2 → v3: the release chain.** |
| 1:12–1:26 | 6. CI | Terminal: `node packages/cli/dist/index.js check demo/docs --from demo/manifests/lantern-v1.json --via demo/manifests/lantern-v2.json --to demo/manifests/lantern-v3.json`, then `echo $?`. Output ends `22 finding(s), 20 blocking. ✗ docs need repair`, and the exit code prints `1`. | The same truth runs in CI. mam check, from version one, via two, to three: twenty-two findings, twenty of them blocking. Exit code one. The release is blocked until the docs are fixed. | **`mam check` exits 1: release blocked.** |
| 1:26–1:37 | 7. Kiro agent | Kiro IDE: the **release-docs-auditor** custom agent runs on the same inputs; the MCP tool calls (`check_docs`, `explain_finding`) are visible, and the answer starts `VERDICT: BLOCK`. *(Record only a real run; see "Before recording".)* | Kiro's custom agent, the release docs auditor, asks the same engine through three MCP tools and answers: verdict, block, with every line and reason. | **Kiro custom agent + MCP: VERDICT: BLOCK** |
| 1:37–1:51 | 8. Kiro spec | Kiro IDE: `.kiro/specs/manual-after-midnight/` with `requirements.md` (scroll to AC-6), `design.md`, `tasks.md`. | Kiro built this spec first. Requirements, design and tasks were approved before a single line of code. One acceptance criterion shaped everything: while you scrub, the text never changes. Only the haunting does. | **Kiro spec: requirements → design → tasks** |
| 1:51–2:04 | 9. Kiro steering + hooks | Kiro IDE: `.kiro/steering/tech.md` (P1–P7, accessibility rules), then the hook list in `.kiro/hooks/`. | Kiro steering held the rules that never bend: the property invariants, accessibility, and no command is ever executed. Kiro hooks are wired to run the checker and the property tests on save. | **Kiro steering + Kiro hooks** |
| 2:04–2:20 | 10. The counterexample | `packages/core/tests/regressions.test.ts`, then `docs/kiro-journal.md` at the Milestone 2 review entry: `--x` → `--x-v2-v2`, and its **Correction** note about the hook. | And the property tests earned their keep. Fast-check shrank a counterexample: a rename that extends its own name got repaired twice. No unit test had caught it. The journal records it, along with every claim we had to correct. | **Property test counterexample: `--x` → `--x-v2-v2`** |
| 2:20–2:30 | 11. Close | Editor at midnight. Click **"↝ Repair all declared"**; the amber glows settle. Clock face at 12. Title, tagline, both URLs. | Twelve declared repairs later, Mara ships at midnight. Manual After Midnight. Find the command-line flags that died while their documentation lived on. | **petiht.com/midnight** · **bastien509.github.io/manual-after-midnight** |

## Notes for the edit

- **Hook claim (scene 9).** It says the hooks are "wired", not that one
  fired. The journal has not observed a firing yet. If you record a real one
  before the video, you can show it and change the line to "Kiro hooks run
  the checker on save".
- **Narration fit.** Rows are timed in proportion to their words, 2.2 to
  2.6 words a second each. Section ends therefore shift by 2 seconds or less
  from the outline: the editor runs to 1:12, CI and the agent to 1:37, and
  the Kiro build story to 2:20. If a take runs over 2:30, trim the scene 6
  sentence "until the docs are fixed".
- **Numbers on screen** come from the demo set: 19 → 18 findings at v2, 22 at
  v3, 12 repairable at v3, exit code 1. Do not edit the manual or manifests
  before recording, or the numbers change.
