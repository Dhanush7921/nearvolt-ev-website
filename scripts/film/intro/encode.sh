#!/bin/sh
# Website files and posters from the renders. Usage: encode.sh <folder with web1080.mkv, med720.mkv, port720.mkv>
set -e
W=$1
O=$(dirname "$0")/../../../public/media
C="-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv"
cut() { # source name x264-crf vp9-crf max-bitrate h264-level
  ffmpeg -v error -y -r 60 -i "$W/$1.mkv" -an -pix_fmt yuv420p -c:v libx264 -preset slow -profile:v high -level "$6" -refs 4 -crf "$3" -maxrate "$5" -bufsize "$5" -g 120 -aq-mode 3 $C -movflags +faststart "$O/intro-$2.mp4"
  ffmpeg -v error -y -r 60 -i "$W/$1.mkv" -an -pix_fmt yuv420p -c:v libvpx-vp9 -b:v 0 -crf "$4" -g 240 -row-mt 1 -tile-columns 2 -threads 4 -deadline good -cpu-used 3 $C "$O/intro-$2.webm"
}
cut web1080 land-1080 22 37 7M 4.2
cut med720 land-720 23 40 3M 3.2
cut port720 port-720 23 40 3M 3.2
# first frame (poster of the film) and finished logo (light and still versions)
for p in web1080:land port720:port; do
  ffmpeg -v error -y -i "$W/${p%%:*}.mkv" -frames:v 1 -c:v libwebp -quality 82 "$O/intro-start-${p##*:}.webp"
  ffmpeg -v error -y -ss 9.5 -i "$W/${p%%:*}.mkv" -frames:v 1 -c:v libwebp -quality 88 "$O/intro-end-${p##*:}.webp"
done
ls -l "$O"/intro-*
