# Snake

[简体中文](README.md)

A pixel-art handheld Snake game: scores above the console, a large LCD board in the middle, and four direction buttons at the bottom, with your best score saved automatically.

Tap the screen to start, pause, resume or restart. On a computer, use arrows or WASD to steer, and Space or Enter to start, pause, resume and restart; phones show a tap hint at the bottom instead.

Each food is worth 10 points and the speed rises with your score. Hitting a wall or yourself ends the game.

Colours derive from NextTodo's theme variables and follow its light/dark scheme and language. The best score syncs through `nt.storage`; no permissions are needed.

## Install

Run `npm install` and `npm run build`, then choose `dist/plugin.zip` in NextTodo under Settings → Plugins → Add plugin → Install from file.
