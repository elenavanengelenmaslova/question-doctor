# Image prompts for the jump scares

The two jump-scare characters are still images generated with ChatGPT from the prompts below,
then cut out and animated in the app with CSS (motion, scale, rotation, shake, blur, light).
They are generic characters, not based on any film, game or comic.

Files go in `frontend/public/scares/`.

## Zombie (Containment Lab)

`zombie.png`

> Photorealistic horror film still of a generic rotting zombie bursting out of a dark doorway and
> lunging straight at the camera, as if about to bite the viewer. Head and upper body only, face
> large in the frame, jaws wide open, cracked grey lips, broken yellowed teeth, sunken milky-white
> eyes with no pupils, grey-green decaying skin, matted dark wet hair, torn filthy shirt collar.
> Both hands reaching toward the lens with long broken fingernails, hands slightly motion-blurred.
> Harsh cold light from below with a faint sickly green tint, deep black shadows. Terrifying but
> no blood or gore. Not based on any existing character. Plain solid pure black background
> (#000000), nothing else in the background. Square, high resolution.

## Mad scientist (Mad Scientist)

`scientist.png`

> Photorealistic horror film still of a generic deranged mad scientist rising up into the frame
> and leaning toward the camera, seen from slightly below. Head and chest only. Wild, electrified,
> messy white hair standing on end, gaunt deeply wrinkled face, manic wide-eyed grin with crooked
> teeth, brass steampunk goggles pushed up on the forehead, bloodshot staring eyes. Stained,
> scorched white lab coat. One hand raised close to the camera holding a glass flask of glowing
> bubbling green liquid, the other hand holding a smaller vial of glowing purple liquid. His face
> is lit from below by the green glow, the rest in deep shadow. Terrifying, not cartoonish, no
> gore. Not based on any existing character. Plain solid pure black background (#000000), nothing
> else in the background. Square, high resolution.

## Mad scientist video (Sora / ChatGPT video)

`scientist-lunge.mp4` — plays over the exam screen like the zombie clip, so it has to work cut out
on black. Fixes for what went wrong with the zombie clip: sharp, no blink at the end, one shot.

> 4-second photorealistic horror film shot, one continuous take, no cuts, locked-off camera at
> chest height. Pure solid black background (#000000) the whole time, nothing else in the frame.
> A generic deranged mad scientist (not based on any existing character) lunges out of the
> darkness straight at the camera. Wild electrified white hair standing on end, gaunt wrinkled
> face, manic wide-open grin with crooked teeth, bloodshot eyes wide open and staring into the
> lens. Scorched, stained white lab coat with brass goggles on the forehead and a leather bandolier
> of small glowing vials across his chest in many colours (lime green, cyan, magenta, orange,
> violet). In his raised right hand a glass flask of glowing bubbling liquid that shifts from toxic
> green to magenta; small electric sparks crackle between his fingers. Timing: 0–1 s he rises into the frame from the
> lower right, lit only by the flask from below; 1–3 s he lunges toward the lens, the flask thrust
> at the camera, face filling most of the frame; 3–4 s he holds the pose, motionless, eyes still
> wide open, while a white-violet lightning flash fills the frame at the very end. His eyes never
> close and he does not blink at any point. Sharp focus on the face throughout, 24 fps, 1080x1080,
> high detail, no motion blur on the face, no text, no logo, no gore, no sound.

If the first result is too tame: "more frantic, more like the scariest moment of a modern horror
film". If he blinks or turns away at the end, ask for the same clip "ending on the frozen lunge
with his eyes wide open".

## Notes

- A black background is easier for ChatGPT than transparency and is removed in the build.
- If the first result is too tame: "make it much scarier, more like a modern horror film poster".
