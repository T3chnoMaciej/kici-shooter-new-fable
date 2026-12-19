#!/usr/bin/env bash
# Kici-Shooter 67 - renders every TTS voice line into public/audio/*.mp3
#
#   tools/gen-voices.sh [output-dir]
#
# Needs: espeak-ng, sox, ffmpeg (with libmp3lame). Everything is synthetic speech
# rendered here - no recordings, no samples. The cat vocals (meow, hiss, purr...)
# are NOT made here: the game synthesizes those at runtime.
#
# Output: mono 22.05 kHz mp3 at 56 kbps, about 0.2 MB in total.
#   sixseven_1..4.mp3   four takes of the kill scream (the engine picks one at random
#                       and multiplies the playback rate by the class voice pitch)
#   sixseven_long.mp3   the stretched TRUE SIX SEVEN scream
#   ann_*.mp3           the over-the-top arena announcer
set -euo pipefail

cd "$(dirname "$0")/.."
OUT="${1:-public/audio}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for tool in espeak-ng sox ffmpeg; do
  command -v "$tool" >/dev/null 2>&1 || { echo "gen-voices: missing tool: $tool" >&2; exit 1; }
done
mkdir -p "$OUT"

RATE=22050
BITRATE=56k

# Cuts leading and trailing silence.
TRIM=(silence 1 0.005 0.4% reverse silence 1 0.005 0.4% reverse)

# say <voice> <words-per-minute> <pitch 0-99> <ssml-or-text> <out.wav>
say() {
  espeak-ng -m -v "$1" -s "$2" -p "$3" -a 140 -w "$5" "$4"
}

# finish <in.wav> <out.wav> <fade-out-seconds>: drops the dead tail, then fades the ends
# (a second pass because sox needs to know the length to fade out).
finish() {
  sox "$1" "$TMP/finish_tmp.wav" reverse silence 1 0.005 0.15% reverse
  sox "$TMP/finish_tmp.wav" "$2" fade t 0.004 "$(soxi -D "$TMP/finish_tmp.wav")" "$3"
}

# encode <in.wav> <name>
encode() {
  ffmpeg -v error -y -i "$1" -ac 1 -ar "$RATE" -c:a libmp3lame -b:a "$BITRATE" "$OUT/$2.mp3"
  printf '  %-22s %5.2f s\n' "$2.mp3" "$(soxi -D "$1")"
}

# ---------------------------------------------------------------------------
# SIX SEVEN - a kid yelling a meme through a cheap toy megaphone.
# Chain: trim -> tape speed-up (cartoon cat formants) -> crunch -> presence boost
#        -> slapback echo -> hard compression -> normalise.
# ---------------------------------------------------------------------------
# scream <take> <voice> <wpm> <pitch> <speed-up> <drive> <slapback-ms> <ssml>
scream() {
  local n="$1" voice="$2" wpm="$3" pitch="$4" speed="$5" drive="$6" slap="$7" ssml="$8"
  say "$voice" "$wpm" "$pitch" "$ssml" "$TMP/ss_raw_$n.wav"
  sox "$TMP/ss_raw_$n.wav" -r "$RATE" -c 1 "$TMP/ss_pre_$n.wav" \
    "${TRIM[@]}" \
    gain -4 \
    speed "$speed" rate "$RATE" \
    highpass 220 \
    overdrive "$drive" 14 \
    gain -9 \
    equalizer 2900 1.1q +5 \
    lowpass 9000 \
    pad 0 0.16 \
    echo 1.0 0.72 "$slap" 0.26 \
    compand 0.002,0.09 6:-70,-58,-22 -3 -90 0.02 \
    norm -1.2
  finish "$TMP/ss_pre_$n.wav" "$TMP/ss_$n.wav" 0.05
  encode "$TMP/ss_$n.wav" "sixseven_$n"
}

echo "SIX SEVEN takes:"
# The four voices are the espeak variants that a speech recogniser still understood
# as "six seven" after the whole chain (see the audio agent notes in dev/audio.html).
scream 1 en-us+klatt3    160 75 1.25 13 70 '<emphasis level="strong">six</emphasis> <emphasis level="strong">seven!</emphasis>'
scream 2 en-us+klatt2    160 55 1.28 15 82 '<emphasis level="strong">six</emphasis> <emphasis level="strong">seven!</emphasis>'
scream 3 en-us+klatt4    160 55 1.24 11 60 'six seven!'
scream 4 en-us+announcer 160 55 1.26 14 76 'six seven!'

# The TRUE SIX SEVEN: "siiiiix seveeeeen!" - slowest TTS rate, stretched further,
# doubled by a chipmunk copy of itself a fifth above (same timing, so the words stay
# clear), pitch bending upwards like a victory yell, long reverb tail.
say en-us+klatt3 80 72 '<prosody rate="x-slow" range="+80%"><emphasis level="strong">six</emphasis> <emphasis level="strong">seven!</emphasis></prosody>' "$TMP/long_raw.wav"
sox "$TMP/long_raw.wav" -r "$RATE" "$TMP/long_a.wav" "${TRIM[@]}" gain -6 tempo -s 0.74 speed 1.18 rate "$RATE"
sox "$TMP/long_a.wav" "$TMP/long_b.wav" pitch 700
sox -m -v 0.85 "$TMP/long_a.wav" -v 0.4 "$TMP/long_b.wav" -r "$RATE" -c 1 "$TMP/long_mix.wav" gain -3
LEN_A="$(soxi -D "$TMP/long_a.wav")"
BEND_AT="$(awk -v a="$LEN_A" 'BEGIN { printf "%.3f", a * 0.55 }')"
BEND_LEN="$(awk -v a="$LEN_A" 'BEGIN { printf "%.3f", a * 0.38 }')"
sox "$TMP/long_mix.wav" "$TMP/long_pre.wav" \
  bend "$BEND_AT",260,"$BEND_LEN" \
  highpass 200 \
  overdrive 15 14 \
  gain -10 \
  equalizer 2900 1.1q +4 \
  lowpass 9000 \
  pad 0 0.85 \
  echo 1.0 0.7 95 0.22 \
  reverb 50 45 90 100 12 -4 \
  remix 1,2 \
  compand 0.002,0.12 6:-70,-58,-20 -3 -90 0.02 \
  norm -1.2
finish "$TMP/long_pre.wav" "$TMP/sixseven_long.wav" 0.35
echo "TRUE SIX SEVEN:"
encode "$TMP/sixseven_long.wav" "sixseven_long"

# ---------------------------------------------------------------------------
# The announcer: deep, slow, far too serious for a book about kittens.
# Chain: trim -> pitch down -> low-end boost -> growl -> big hall reverb
#        -> compression -> normalise.
# ---------------------------------------------------------------------------
# announce <id> <wpm> <pitch-cents> <ssml>
announce() {
  local id="$1" wpm="$2" cents="$3" ssml="$4"
  say en-us+announcer "$wpm" 28 "$ssml" "$TMP/${id}_raw.wav"
  sox "$TMP/${id}_raw.wav" -r "$RATE" "$TMP/${id}_pre.wav" \
    "${TRIM[@]}" \
    gain -6 \
    pitch "$cents" \
    highpass 70 \
    bass +7 130 \
    gain -6 \
    overdrive 9 12 \
    gain -9 \
    equalizer 2400 1.2q +3 \
    lowpass 8500 \
    pad 0.02 0.75 \
    echo 1.0 0.55 120 0.18 \
    reverb 52 55 95 100 18 -2 \
    remix 1,2 \
    compand 0.004,0.14 6:-70,-56,-18 -3 -90 0.02 \
    norm -1.2
  finish "$TMP/${id}_pre.wav" "$TMP/$id.wav" 0.3
  encode "$TMP/$id.wav" "$id"
}

echo "Announcer:"
announce ann_first_blood 118 -260 '<emphasis level="strong">First</emphasis> <emphasis level="strong">meow!</emphasis>'
announce ann_double      122 -240 '<emphasis level="strong">Double</emphasis> kitty!'
announce ann_triple      122 -220 '<emphasis level="strong">Triple</emphasis> meow!'
announce ann_multi       122 -200 '<emphasis level="strong">Multi</emphasis> <prosody rate="slow">mrrow!</prosody>'
announce ann_rampage     116 -280 'Kitty <prosody rate="slow"><emphasis level="strong">rampage!</emphasis></prosody>'
announce ann_headshot    118 -260 '<emphasis level="strong">Head shot!</emphasis>'
announce ann_humiliation 112 -300 '<prosody rate="slow"><emphasis level="strong">Cucumber!</emphasis></prosody>'
announce ann_one_minute  132 -240 'One minute remaining.'
announce ann_last_ten    128 -240 'Ten <emphasis level="strong">seconds!</emphasis>'
announce ann_fight       100 -300 '<prosody rate="slow"><emphasis level="strong">Fight!</emphasis></prosody>'
announce ann_winner      124 -260 'You are the <prosody rate="slow"><emphasis level="strong">sigma!</emphasis></prosody>'
announce ann_loser       116 -320 '<prosody rate="slow">Skill <emphasis level="strong">issue.</emphasis></prosody>'
announce ann_true67      108 -280 '<emphasis level="strong">True,</emphasis> <emphasis level="strong">six,</emphasis> <emphasis level="strong">seven!</emphasis>'
announce ann_poop        112 -280 '<prosody rate="slow"><emphasis level="strong">Stinky!</emphasis></prosody>'
announce ann_revenge     112 -280 '<prosody rate="slow"><emphasis level="strong">Revenge!</emphasis></prosody>'
announce ann_vote        134 -230 'Vote for the next map.'

TOTAL="$(du -cb "$OUT"/*.mp3 | tail -1 | cut -f1)"
echo "Done: $(ls "$OUT"/*.mp3 | wc -l) files, $((TOTAL / 1024)) KB in $OUT"
