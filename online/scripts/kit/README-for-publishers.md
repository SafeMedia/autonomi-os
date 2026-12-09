# Publishing {{name}} for Autonomi OS

This folder holds everything you need to publish **{{name}}** on the Autonomi
network yourself, signed with your own key, so that Autonomi OS can offer it
to its users as your app.

We made the pack. Whether it is published is your decision. Nothing in this
folder is uploaded or published until you do it yourself, and nothing in it
contacts any server.

## What is in this folder

- `{{zipName}}`: the app pack, not signed yet.
- `sign-pack.mjs`: a small program that makes your signing key, signs the pack
  and checks it. It needs Node.js 20 or later and nothing else. You are welcome
  to read it first.
- `README-for-publishers.md`: this guide.
- `LICENSE-kit.txt`: the licence of `sign-pack.mjs` (MIT).

First check that the files arrived unchanged. In this folder, run:

```sh
shasum -a 256 {{zipName}} sign-pack.mjs
```

It must print:

```
{{zipSha256}}  {{zipName}}
{{signPackSha256}}  sign-pack.mjs
```

If we also gave you these two values another way (by email, for example),
compare them with those too.

`node --version` must print v20 or later. Node.js is at https://nodejs.org.

## What the pack is

Autonomi OS is a desktop that runs in a web browser. Its apps come as packs:
one zip file per app. When someone opens an app, Autonomi OS downloads its
pack, checks the signature and runs the app in a sealed frame. The app cannot
see the rest of the desktop or the person's files, and it reaches the internet
only as far as its permissions allow.

The signature says who published the pack. Autonomi OS shows the publisher's
name next to the fingerprint of the key that signed the pack, and once someone
has installed the app it accepts updates only when they are signed with the
same key. The key you make in step 1 is, in effect, your identity as the
publisher of {{name}}.

Autonomi is a network that stores files for good. Anyone can download a file
from it by its address, and nobody can change or delete the file afterwards,
not even whoever uploaded it.

### Which files are yours

The pack is {{name}} version {{version}} (pack id `{{id}}`): {{fileCount}}
files, {{unpackedSize}} unpacked, {{zipSize}} as a zip.

These are the app's own files, as they are in the copy Autonomi OS runs.
Whatever of these is yours stays yours: publishing them is your decision, and
we claim no rights in them.

{{appFiles}}

These files were added by Autonomi OS. They start the app inside Autonomi OS
and connect it to the desktop, and you may publish them as part of the pack.
The code among them is ours, under the MIT licence.

{{packFiles}}

### What the app may do

Autonomi OS lists these permissions in its App Store, where people can
switch each one off:

{{permissions}}

{{internet}}

## 1. Make your signing key, once

Keep the key in a folder of its own, outside this kit folder:

```sh
mkdir -p ~/autonomi-keys
chmod 700 ~/autonomi-keys
node sign-pack.mjs generate-key --out ~/autonomi-keys/{{id}}-signing-key.json
```

It prints your public key and its fingerprint:

```
Public key:  <43 characters>
Fingerprint: xxxx xxxx xxxx xxxx
```

The public key and the fingerprint may be shown to anyone. The key file holds
your private key: only you can read it, the program never prints it, and it
never overwrites a file that already exists. Make a backup copy now, for
example in your password manager or on an encrypted USB stick.

- If you lose the key file, you cannot sign updates of {{name}}. People who
  installed it would have to uninstall it, losing what it saved, to move to a
  copy signed with a new key.
- If someone else gets the key file, they can sign packs that look like yours.

A key file made by Autonomi OS's own `yarn keys:generate` works here too.

## 2. Sign the pack

```sh
node sign-pack.mjs sign {{zipName}} --key ~/autonomi-keys/{{id}}-signing-key.json --publisher "Your name" --out {{signedName}}
```

- `--publisher` is the name people see next to your key in Autonomi OS, for
  example your company's name: one line of at most 48 characters. It is
  written into the pack's `manifest.json`, the only file signing changes.
- Signing adds `signature.json`: the SHA-256 of every file in the pack, signed
  with your key (Ed25519).
- The program prints your public key, its fingerprint and the SHA-256 of the
  signed pack. Keep what it prints.

Signing the same zip again, with the same key and name, gives exactly the same
file.

## 3. Check the signed pack

```sh
node sign-pack.mjs verify {{signedName}} --against {{zipName}}
```

The last line must be `Verdict:     valid`. This checks the signature the way
Autonomi OS checks it, and that the signed pack holds exactly the files of the
unsigned one, with nothing changed but the publisher name.

Please do not change the pack in any other way: we check the uploaded pack
against this kit before we list it. If something in it should change, tell us
and we will make a new kit.

## 4. Upload it to Autonomi

Uploads are made with Autonomi's command-line tool, `ant`, and paid for from a
crypto wallet. These steps follow Autonomi's documentation for `ant` 0.3.9;
see https://docs.autonomi.com for anything newer. The commands are for macOS
and Linux.

**Install ant**, either with npm:

```sh
npm install -g @withautonomi/ant
```

or with Autonomi's install script (it downloads `ant` from the project's
GitHub releases):

```sh
curl -fsSL https://raw.githubusercontent.com/WithAutonomi/ant-client/main/install.sh | bash
```

**Use a separate wallet for uploads**, holding only a little: some ANT, which
pays for the storage, and a little ETH on Arbitrum One, which pays the
transaction fee. Autonomi's documentation gives the ANT token's contract on
Arbitrum One as `0xa78d8321B20c4Ef90eCd72f2588AA985A4BDb684`. Autonomi warns
that an upload can give the payment contract permission to spend the wallet's
ANT, and that a failed upload may still have spent funds, so keep little in
it. Leave the network settings at their defaults (Arbitrum One).

**Give ant the wallet's private key, for one terminal window only.** This is
Autonomi's own recipe; the key is typed at a hidden prompt and stays out of
your shell history:

```sh
unset SECRET_KEY
printf 'Wallet private key: '
read -r -s SECRET_KEY
printf '\n'
export SECRET_KEY
```

The short form, `SECRET_KEY=0x... ant file upload {{signedName}} --public`,
also works, but it writes the wallet key into your shell history. Either way,
run nothing but `ant` in that window, and close it when you are done.

**Check the cost, then upload:**

```sh
ant wallet balance
ant file cost {{signedName}}
ant file upload {{signedName}} --public
```

- `--public` is essential. Without it nobody else can download the pack.
- The upload prints the pack's **address**: 64 characters, each 0-9 or a-f.
  Copy it exactly.

**Cost.** Autonomi charges once, per stored piece of up to 4 MB (4,190,208
bytes), plus the Arbitrum transaction fee. This pack is {{zipSize}}, so expect
about {{pieces}} pieces: a few cents at the reference price of 2 October 2026
(about $0.005 a piece). `ant file cost` gives the real figure, and Autonomi
says an estimate is not a maximum.

**Permanence.** Nothing uploaded can be deleted or changed, by you or by
anyone. In Autonomi's words: "You pay once when you upload a file" and "it's
stored for the lifetime of the Network". Check twice, upload once. A new
version is a new upload with a new address; the old one stays available.

## 5. Check the upload

Downloading is free and needs no wallet, so use an ordinary terminal:

```sh
ant file download <address> -o check.zip
shasum -a 256 check.zip {{signedName}}
```

The two values must be the same.

## 6. What to send us

1. **The address** the upload printed (64 characters).
2. **Your public key**: the 43 characters `sign-pack.mjs` printed, with its
   fingerprint so we can compare them.
3. **The publisher name** you gave with `--publisher`.

Never send the key file or the wallet key, to us or to anyone.

## What happens next

We download your pack from its address, check it against this kit with
`sign-pack.mjs verify --against`, and add the address, your public key and
your publisher name to Autonomi OS's list of apps. From its next release on,
Autonomi OS installs {{name}} from your upload only, refuses any copy not
signed with your key, and shows people who install it your name and your
key's fingerprint:

```
Your name · key xxxx xxxx xxxx xxxx
From the Autonomi network · 1a2b3c4d…5e6f7a8b
```

To publish a new version later, ask us for a new kit, sign it with the same
key, upload it and send us the new address. People who installed the app get
the update only when it is signed with the same key.

If anything here is unclear, reply to whoever sent you this kit.
