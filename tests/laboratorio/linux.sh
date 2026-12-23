#!/usr/bin/env bash
# Laboratório temporário (sai no próximo commit): o gravador e o papel de parede do Sway na máquina do GitHub.
cd "$(mktemp -d)" || exit 0
for f in "" "-r 30"; do timeout --preserve-status -s INT -k 10 2 wf-recorder -D $f -y -x yuv420p -f a.mp4 > a.txt 2>&1; echo "LAB wf-recorder [$f] código $?"; tail -4 a.txt | cut -c1-300; ls -la a.mp4; ffprobe -v error -show_entries stream=avg_frame_rate,nb_frames,duration -of csv a.mp4; rm -f a.mp4; done
convert -size 64x64 xc:'rgb(200,30,30)' v.png
swaybg -i "$PWD/v.png" -m fill > b.txt 2>&1 & sleep 3; echo "LAB swaybg:"; cut -c1-300 b.txt | head; grim t.png; convert t.png -crop 1x1+600+400 txt:- | tail -1
command -v bwrap || echo 'LAB sem bwrap'; ls /usr/libexec/glycin-loaders/*/ 2>/dev/null | head; sysctl kernel.apparmor_restrict_unprivileged_userns
kill %1
exit 0
