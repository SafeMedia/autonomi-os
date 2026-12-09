---
title: For AI agents
description: Teach an AI agent to build Autonomi OS apps. Point it at the skill's SKILL.md, install the skill from its zip, or give it llms.txt, with a prompt to start from.
---

## Point your agent here

Give the agent this address, and ask it to read it and follow it:

```text The skill's address
{{url:skill}}
```

`SKILL.md` is an Agent Skill: concise instructions for building, signing, testing and publishing an Autonomi OS app, which link everything else the agent needs: the pages of this wiki's [Building apps](/developers/apps/) section as Markdown, two example packs, TypeScript declarations of `window.os`, and the pack tool that signs a pack. Any agent that can read a web page can use it, and it is what we recommend.

## Three things you can give an agent

1. **The skill's instructions**, for any agent that can fetch a URL. This is the one we recommend.

   ```text SKILL.md
   {{url:skill}}
   ```

2. **The skill as a zip**, for an agent that installs skills from a folder: Claude Code, the Claude apps, and others that read `SKILL.md` folders.

   ```text The skill's zip
   {{url:zip}}
   ```

3. **llms.txt**, for tools and agents that look for it. It lists every page of these docs as Markdown, hosting included, and `llms-full.txt` holds them all in one file.

   ```text llms.txt
   {{url:llms}}
   ```

Every page of this wiki is also there as Markdown, at its address followed by `index.md`, such as `{{site}}/developers/apps/manifest/index.md`.

## Install the skill

The zip holds one folder, `autonomi-os-apps`, with `SKILL.md` at its top.

**Claude Code.** Unzip it into your skills folder, for every project, or into `.claude/skills` inside one project:

```sh Install the skill for Claude Code
curl -fsSLO {{site}}/developers/skill/autonomi-os-apps.zip
mkdir -p ~/.claude/skills
unzip autonomi-os-apps.zip -d ~/.claude/skills
```

That gives `~/.claude/skills/autonomi-os-apps/SKILL.md`, which Claude Code finds by itself. Ask, for example, "Use the autonomi-os-apps skill to build an app for Autonomi OS that …".

**The Claude apps.** Add it as a skill of your own by uploading the zip: at the time of writing under Customize › Skills, with code execution switched on in the settings.

**Other agents.** Unzip it wherever the agent keeps its skills. An agent with no notion of skills can read `SKILL.md` like any file, and follow its links.

To update the skill, download the zip again: its address stays the same, and its content follows this wiki.

## A prompt to start from

Replace the parts in angle brackets:

```text Prompt
Read {{url:skill}} and the reference files it links to. Then build me an app for Autonomi OS: <what the app should do>.

Make it a pack in a folder named <folder>, starting from the skill's hello-pack or notes-pack. Give it the id <com.yourname.app>, "<your name>" as its publisher, and only the permissions it needs, each with a reason.

Build it with the skill's pack.mjs. If I have no signing key yet, make one with `node pack.mjs keygen` in my home folder, outside the app's folder, and never print its contents. Run `node pack.mjs verify` on the zip. Then tell me how to install it from the App Store's Dev section, and what to try.

Do not upload anything or pay for anything: I will publish it myself.
```

With the skill installed, the first line can be "Use the autonomi-os-apps skill."

## What the skill holds

{{skillFiles}}

## Keep in mind

- The agent works on your computer, and your signing key is made there. It is your identity as the app's publisher: back it up, and keep it out of chats and out of the app's folder.
- Publishing costs money and cannot be undone. The skill tells an agent to leave it to you: you upload in the OS, which shows the price before anything is paid.
- An agent can build and check a pack by itself, but trying it in the OS takes a browser. An agent that cannot drive one hands you the zip and the steps to install it.
