# What Lunaris can do in the chat

A language model never touches Nocturne itself. It can only ask for one of the tools below, and Nocturne checks every request before anything happens. Whatever
she *says* does nothing, so she can talk as freely as she likes.

They're under `TOOLS` in [app/src/lunaris.ts](../app/src/lunaris.ts). `npm run check` fails when one isn't in this table.

| Tool | Permission | What it's for | Try saying |
|---|---|---|---|
| `play_by_name` | Playback or Queue | A whole playlist, album or artist, or one song, by its name. Albums and playlists keep their order. Now, next, or at the end of the queue | "Put on Late drive" |
| `play_songs` | Playback or Queue | Songs she's found: now, next, or at the end of the queue | "Play something calm from the 90s" |
| `playback` | Playback | Play, pause, next, previous, and back from the radio or a podcast to your own music | "Skip this" |
| `adjust` | Playback, never asks | Volume, shuffle, repeat, a place in the song, a heart, stars, keeping a radio station, a sleep timer | "Turn it up a bit" |
| `change_queue` | Queue | What comes after this song: calmer, livelier, similar, different, taking songs out, or nothing | "Calmer from here", "Less Halden" |
| `journey` | Playback | A journey to a mood by a certain time, or to another song or artist. She can start one, change it, end it and say how it's going | "Calm by 11 pm", "Wake me up over 30 minutes", "Take me from this to Daft Punk" |
| `make_playlist` | Playlists | A new playlist | "An hour of rainy night songs" |
| `make_smart_playlist` | Playlists | A playlist made of rules, which keeps itself up to date | "Always have my loved songs I haven't heard in a month" |
| `add_to_playlist` | Playlists | More songs on a playlist you have | "Add those to Late drive" |
| `want_song` | Playlists | Songs you don't have yet, on your want list | "Remind me to buy that" |
| `search_library` | Search | Finding songs by name, genre, year, tempo, energy, stars, or when you last played them | "What do I have from 2019?" |
| `search_lyrics` | Search | Finding songs by what's sung in them. Only looks at lyrics that are here already, in your files or looked up before | "Which one goes 'left my name on the last train'?" |
| `library_overview` | Search | What your library's made of, and which playlists there are | "What do I mostly listen to?" |
| `now_playing` | Search | What's on, and what's next | "What's this?" |
| `listening_history` | Search | What you really heard over some days, or song by song for one day or evening | "What was on Tuesday night?" |
| `open` | Nocturne, or Playback for stations and podcasts | A look, an arrangement, a pane, a visualizer, karaoke, the small windows, a radio station from your dial or the online directory, or a podcast you follow | "Show me the lyrics", "Switch to LoFi", "Put on some jazz radio", "Play the latest podcast" |
| `nocturne_help` | None | How something's done in Nocturne, and where a setting is, read from the settings as they are. Opens the right page if you ask | "How do I turn on crossfade?" |
| `yourself` | None (dancing: Nocturne) | Short or Chatty, what she wears on her feet, where the small one sits, and dancing on stage | "Go barefoot", "Sit on the Songs pane", "Dance!" |
| `remember` | Memory | A short note about your taste, for later chats | "Remember that I hate live albums" |

## Permissions

Search, Playlists, Queue, Playback and Nocturne are each **Allow**, **Ask** or **Off** in Settings > Lunaris. Nocturne is on Allow to begin with, because all it changes is what's
on screen.

- **Ask** shows a card first. Nothing happens until you say yes.
- **Off** means she isn't even told the tool exists.
- With two permissions, she has the tool as long as one of them is on, and it checks the other when it's needed.
- **Stations** come from your dial if one fits. Otherwise what you asked for goes to the station directory, the same one the Radio pane searches, and only then.
- **`adjust`** doesn't ask, because a question before every volume change would be in the way. Everything it does has an Undo, and she can turn the volume up by 20 at most
  for each thing you ask.

## Short and Chatty

**Short** sticks to your music, in a sentence or two. **Chatty** is company too: she'll talk about anything and has opinions. It's in Settings, or just tell her. Neither
changes what she's allowed to do.

If Search is on Allow, she also hears the time of day, what's playing, and (when she's Chatty) who you've listened to most this past week, so she has something to talk
about. With a model on this PC none of that leaves it.

She can be wrong about bands and dates, and small models more often.

## What she can't do

- **Files, tags, and deleting anything.** One misunderstanding could cost something that can't be brought back.
- **Settings**, other than looks and what's about herself. She can take you to any of them. What she's allowed to do is up to you, never her.
- **Speak up by herself.** She answers when she's asked.
- **Use songs she hasn't seen.** Numbers that didn't come from a search are thrown out, so she can't make songs up.

## How much she can keep in mind

Everything said so far has to fit into the model, along with her tools, which take about 3,900 tokens. Nocturne asks LM Studio and llama.cpp how much the model holds the
way it's loaded, and leaves out what doesn't fit: long lists of songs from before first, then the oldest messages. 8,192 tokens is enough for a normal chat, and 16,384 is
better for long ones.

## Adding a tool

1. **See if one she has can do it.** Small models choose worse the longer the list is, so it should stay at about 19.
2. Add it to `TOOLS`. `can` is the permission it's under, `say` tells the model when to use it, and `args` what it takes. Whatever comes in is checked against `args`.
3. Have `run` say what really happened, in a sentence, or what's wrong and what would work instead. She can only be as right as that is.
4. If it changes something, hand it to `luna.offer` as a card with an Undo. If it's tiny, use `luna.did` with an Undo.
5. Add it to the table here. What `nocturne_help` knows besides the settings is in [guide.ts](../app/src/luna/guide.ts).
6. Try it on a small model, asking the way people really ask.
