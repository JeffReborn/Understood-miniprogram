# Project: Interpersonal Signal Analyzer Mini Program (MVP v0)

## Goal

Build a minimal WeChat Mini Program that analyzes a given text message (work / social / relationship) and returns a structured "signal analysis" report.

This product provides text-structure analysis and communication phrasing templates only.
It does NOT provide psychological diagnosis, legal/medical/financial advice, or harassment/insult content.

## Scope (MVP v0 Only)

### Pages

1. Home Page
   - Textarea input (user pastes 1–6 lines of text; <= 600 Chinese chars)
   - Scenario selector: Workplace / Social / Relationship (3 options)
   - Tone selector: Neutral / Gentle (default Neutral)
   - Submit button
   - Example quick-fill button

2. Report Page
   - Render structured JSON report returned from cloud function
   - Clean card layout
   - Always show disclaimer at bottom

### Architecture

- WeChat Mini Program
- CloudBase cloud function: generateAnalysis
- No database in v0
- No login
- No community posting, no user-to-user content feed

## Output JSON Schema (STRICT JSON ONLY)

{
"input_summary": string,
"scenario": "workplace" | "social" | "relationship",
"signal_scores": {
"tone_intensity": 1|2|3|4|5,
"warmth": 1|2|3|4|5,
"distance": 1|2|3|4|5,
"pressure": 1|2|3|4|5
},
"interpreted_signals": {
"emotion_tendency": "neutral"|"positive"|"cautious"|"cold"|"annoyed"|"testing",
"responsibility_shift": "none"|"possible"|"clear",
"boundary_signal": "none"|"soft"|"clear"
},
"plain_language": string[],
"what_to_verify": string[],
"safe_reply_templates": {
"low_risk": string[],
"balanced": string[],
"assertive": string[]
},
"safety_flags": {
"sensitive": boolean,
"reason": string
},
"disclaimer": string
}

## Output Constraints / Safety

- Must be neutral, non-insulting, non-harassing.
- Must not encourage conflict, revenge, discrimination, or personal attacks.
- Must not diagnose (no "you have depression/narcissist" etc).
- Reply templates must be polite and safe; no manipulation or intimidation.
- If input contains violence, self-harm, hate, explicit sexual content, or illegal topics:
  - set safety_flags.sensitive=true
  - provide a short neutral response and safe alternatives; keep templates generic.

## UI Principles

- Minimal, card layout
- Bullets, short lines
- No long paragraphs
- No sensational labels (avoid "PUA", "渣男", "精神控制" etc.)

## Safety Layer (Cloud Function)

1. Force strict JSON output
2. Retry once if parsing fails
3. Post-filter banned terms (insults / discriminatory / investment / medical diagnosis)
4. Always include disclaimer
