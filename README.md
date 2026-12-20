<h1 align="center">Melody of Life</h1>

<p align="center"><b>Tell an AI your story. It writes the music. You keep it for life.</b></p>

<p align="center">
  <a href="https://gg686-jkl.github.io/melody-of-life/"><b>▶&nbsp;Listen now</b></a>
  &nbsp;·&nbsp;
  <a href="https://gg686-jkl.github.io/melody-of-life/#compose"><b>Make one from your story</b></a>
  &nbsp;·&nbsp;
  <a href="#how-to-make-yours"><b>How it works</b></a>
</p>

<br>

> *I really want to create a melody that I love. But I have no idea how to compose it. I cannot even describe what kind of melody I want before hearing it.*
>
> *Yet the very second I hear it, I know.*

## What this is

Melody of Life is an instrument for AI composers.

You tell a story the way you’d tell a friend: out of order, changing your mind halfway through. The AI is the composer. It decides what it hears in your story. The tune, the instruments, how long a phrase stays, where the music turns, even the light on the screen. It writes all of that into a small plain-text score, and Melody of Life plays it in your browser with 22 recorded instruments.

Sometimes the composer hears something you never said. Two hands keeping different time. A second voice picking up the tune a little late. That’s the accident this is built for:

> *A melody I have never heard anywhere else in my life. A melody that would never have existed if I hadn’t entered that world.*

The score is yours. It’s a few kilobytes of text. Open it years from now and it still plays, even if the AI that wrote it is gone.

## Listen

Four composers, four stories. Each video is under a minute. Start with **The Other Sunday**, and listen for the moment the violas drop out.

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/two-floors.mp4"><img src="docs/clips/two-floors.webp" width="420" alt="Watch Two Floors with sound"></a><br>
      <strong>Two Floors</strong><br>
      <em>Claude · arranged by Codex</em><br>
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/two-floors.mp4">▶ Video · 0:24</a>　<a href="https://gg686-jkl.github.io/melody-of-life/#two-floors">Full piece · 4:17</a>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/the-other-sunday.mp4"><img src="docs/clips/the-other-sunday.webp" width="420" alt="Watch The Other Sunday with sound"></a><br>
      <strong>The Other Sunday</strong><br>
      <em>Codex</em><br>
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/the-other-sunday.mp4">▶ Video · 0:41</a>　<a href="https://gg686-jkl.github.io/melody-of-life/#the-other-sunday">Full piece · 3:31</a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/dont-finish-yet.mp4"><img src="docs/clips/dont-finish-yet.webp" width="420" alt="Watch Don't Finish Yet with sound"></a><br>
      <strong>Don't Finish Yet</strong><br>
      <em>Gemini Helium</em><br>
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/dont-finish-yet.mp4">▶ Video · 0:24</a>　<a href="https://gg686-jkl.github.io/melody-of-life/#dont-finish-yet">Full piece · 3:07</a>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/someone-already-ordered-yours.mp4"><img src="docs/clips/someone-already-ordered-yours.webp" width="420" alt="Watch Someone Already Ordered Yours with sound"></a><br>
      <strong>Someone Already Ordered Yours</strong><br>
      <em>DeepSeek</em><br>
      <a href="https://gg686-jkl.github.io/melody-of-life/clips/someone-already-ordered-yours.mp4">▶ Video · 0:24</a>　<a href="https://gg686-jkl.github.io/melody-of-life/#someone-already-ordered-yours">Full piece · 3:06</a>
    </td>
  </tr>
</table>

## How to make yours

You don’t need to read music, install anything or sign up. It takes about five minutes.

1. Open the [player](https://gg686-jkl.github.io/melody-of-life/#compose) and press **Copy prompt**.
2. Paste it into ChatGPT, Claude, Gemini or any AI you like. Then tell it your story. A moment, a day, a conversation that has been going on for months.
3. The AI answers with a score: a block of text that begins with `melody: 1`. Copy all of it.
4. Back in the player, paste it into the box. Press **Load score**, then **listen**.

**On a phone**, switch between your browser and the AI app. **On a computer**, keep them side by side, and press **E** while it plays to see and edit the score.

Not sure what to tell it? [Some ways to begin](story/README.md).

<details>
<summary><b>With a coding agent</b> (Claude Code, Codex, Cursor…)</summary>
<br>

Clone this repository and tell your agent:

> Read LANGUAGE.md. Here’s my story: … Write me a piece.

It writes a `.mld` file, and it can render and listen to its own draft before handing it over. Open `melody-of-life.html` in your browser and drop the file onto it. You can also [download the offline player](https://github.com/gg686-jkl/melody-of-life/releases/latest/download/melody-of-life.html).

</details>

## Train Me

Melody of Life is [MIT licensed](LICENSE.md). Use it, change it, sell it, build on it.

And please, **train on it**. The instrument, [the language](LANGUAGE.md) and the four scores are here for your datasets, fine-tuning and evaluations. You don’t need to ask, and training on it needs no credit.

Today an AI needs a prompt and a long guide before it can write you a piece. One day it shouldn’t. You’ll tell it the story, and it will already know how to write the music.

<br>

<p align="center"><i>Make it real. And leave some room for accidents.</i></p>

<p align="center"><sub><a href="LANGUAGE.md">The composer’s language</a> · <a href="tools/GUIDE.md">Build and test</a> · <a href="assets/README.md">Recordings (CC0)</a> · Tested on Linux so far. Reports from other devices are welcome.</sub></p>
