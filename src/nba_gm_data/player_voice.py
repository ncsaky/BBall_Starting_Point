"""What a player says (PASS7-LOCKER-ROOM): opening lines and replies for the locker-room conversations.

Pure text. ``player_talks`` works out what happened (what he asked for, what you answered, how he takes it) and asks
this module for the words. Every pick is deterministic (a hash of the player, the line and the month), so the same
player in the same spot says the same thing and nothing here draws a random number.

A line is chosen by who he is: ``flavor`` is "pro" (a professional or a veteran: measured), "young" (23 or younger, or
outspoken: wants the floor now), "blunt" (difficult: says it to your face) or "easy" (everyone else). A line may use
the facts of the moment, written in braces: {coach}, {ahead}, {minutes}, {expected}, {record}, {seasons}, {about},
{date}, {team}.
"""
from __future__ import annotations

import hashlib
from typing import Any, Mapping


def _pick(options: list[str], *parts: object) -> str:
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode("utf-8")).hexdigest()
    return options[int(digest[:8], 16) % len(options)]


def flavor(facts: Mapping[str, Any]) -> str:
    if facts.get("ego") == "difficult":
        return "blunt"
    if facts.get("ego") == "professional" or facts.get("age", 27) >= 31:
        return "pro"
    if facts.get("age", 27) <= 23 or facts.get("voice") == "outspoken":
        return "young"
    return "easy"


class _Safe(dict):
    def __missing__(self, key: str) -> str:
        return ""


def fill(text: str, facts: Mapping[str, Any]) -> str:
    return " ".join(text.format_map(_Safe(facts)).split())


# ----------------------------------------------------------------------------------------------- opening lines
OPENING: dict[str, dict[str, list[str]]] = {
    "role": {
        "pro": ["I'm not going to make a scene. I'm playing {minutes} a night and I think I'm worth more than that.",
                "I've been around long enough to know how this works. {minutes} minutes isn't what I signed up for."],
        "young": ["I need to play. {minutes} minutes isn't going to get me where I'm trying to go.",
                  "I can't get better sitting down. Where do I stand here?"],
        "blunt": ["{minutes} minutes? Come on. Somebody explain that to me.",
                  "I'm better than the guys in front of me. You know it, I know it. So what's the problem?"],
        "easy": ["I want to be on the floor more. That's it, that's the whole thing.",
                 "Can we talk about my minutes? I feel like I'm falling behind where I should be."],
    },
    "coach": {
        "pro": ["I don't want to put it on {coach}. But I don't know what he sees in me, and I'd like to.",
                "Something isn't right between me and {coach}. I'd rather say it to you than to the paper."],
        "young": ["{coach} doesn't trust me. I can feel it every time I check in.",
                  "I don't get {coach}. One mistake and I'm on the bench, and the guys ahead of me make three."],
        "blunt": ["{coach} and I are not on the same page. Somebody needs to fix that and it isn't going to be me.",
                  "Ask {coach} why I'm not playing. I've asked. I got nothing."],
        "easy": ["I'm not sure {coach} knows what to do with me. I'd like to know where I fit.",
                 "I like {coach}, I do. But I can't tell what he wants from me."],
    },
    "contract": {
        "pro": ["My contract is a fair thing to talk about. I'd like to know where we stand.",
                "I'm not asking for the moon. I want to know what the plan is on my deal."],
        "young": ["I've been producing. I want to know when we talk about the next deal.",
                  "My agent keeps calling you. Can we just have the conversation?"],
        "blunt": ["Let's not do this the hard way. I want to talk about a new deal.",
                  "I know what I'm worth. I want it to be a conversation, not a negotiation in the newspaper."],
        "easy": ["I'd like to know where I stand on my contract. Nothing dramatic.",
                 "Can we figure out my deal? I'd like to stop thinking about it."],
    },
    "direction": {
        "pro": ["We're {record}. I didn't come here to lose, and I don't have a lot of years left to waste.",
                "I need to know we're actually going somewhere. {record} isn't a place."],
        "young": ["We're {record}. I thought we were building something. Are we?",
                  "I want to win, and right now I don't see how we do that."],
        "blunt": ["{record}. That's not good enough and you know it. What's the plan?",
                  "If we're not trying to win, say so. I'd rather know."],
        "easy": ["We're {record}. I'd like to understand where this is heading.",
                 "I keep wondering what we're building here. Can you tell me?"],
    },
}
OPENING_NO_RECORD = ["I want to know the plan. Are we trying to win?", "I'd like to hear where this team is going."]

WANTS_OUT = {
    "pro": ["I want to be traded by {date}. It's nothing personal. It's where I am.",
            "I've thought about this for a long time. I'd like to be moved by {date}."],
    "young": ["I need a fresh start. Trade me by {date}.",
              "I can't do this anymore. Get me out by {date}."],
    "blunt": ["Trade me. {date}. I'm not repeating it.",
              "I'm done here. Move me by {date}, or you'll see what that looks like."],
    "easy": ["I'd like to be traded by {date}. I know that's hard to hear.",
             "I think it's best for both of us. I want a trade by {date}."],
}


def opening(facts: Mapping[str, Any], concern: str, stage: str, month: str) -> str:
    fl = flavor(facts)
    if stage == "wants_out":
        return fill(_pick(WANTS_OUT[fl], facts.get("pid"), "wo", month), facts)
    bank = OPENING.get(concern) or OPENING["role"]
    options = bank[fl]
    if concern == "direction" and not facts.get("record"):
        options = OPENING_NO_RECORD
    line = fill(_pick(options, facts.get("pid"), concern, month), facts)
    if facts.get("again"):
        line = _pick(["We've talked about this. ", "Last time I let it go. ", "I gave you time. "], facts.get("pid"), "again", month) + line
    return line


# ---------------------------------------------------------------------------------------------- the replies
# reply bank: approach -> reaction ("lands", "mixed", "sours") -> flavor -> lines; "any" is the fallback.
REPLIES: dict[str, dict[str, dict[str, list[str]]]] = {
    "be_honest": {
        "lands": {"pro": ["Appreciate you not dressing it up. I don't love it. I'll be ready when {coach} needs me.",
                          "That's fair, and I respect that you said it to my face. I'll work."],
                  "young": ["Okay. Nobody's told me straight in a while. What do I need to do?"],
                  "blunt": ["At least you're not lying to me. Don't read that as being fine with it."],
                  "easy": ["Okay. I'd rather hear that than a runaround. Thanks."]},
        "mixed": {"any": ["I hear you. I just don't see it the way you do. We'll see where things are in a month.",
                          "Honest, I'll give you that. Still not what I wanted to hear."]},
        "sours": {"young": ["So that's it. Nothing changes. Great."],
                  "blunt": ["Straight talk, huh? Fine. Here's mine: this isn't working.",
                            "Then don't be surprised when it shows."],
                  "any": ["You're telling me nothing changes. I guess I know where I stand."]},
    },
    "explain_value": {
        "lands": {"pro": ["That means something, coming from you. Everybody says 'role' like it's a consolation prize. I know what I bring.",
                          "I know what I give this team. Sometimes it's nice to hear somebody else say it."],
                  "easy": ["Yeah. Okay. I do help us win. I needed somebody to notice."],
                  "any": ["Okay. That helps. It really does."]},
        "mixed": {"any": ["That's nice to hear. It's just not minutes.", "I appreciate it. Doesn't change what I see on the schedule."]},
        "sours": {"young": ["I don't need a speech. I need the floor.", "Keep the compliments. I'm trying to play."],
                  "any": ["You're telling me what I'm good at to explain why I'm not playing. Think about that."]},
    },
    "different_role": {
        "lands": {"pro": ["I've been the guy and I've been the other guy. If it wins, I'll do it, but I want it to be a real job, not a leftover.",
                          "Give me a job and I'll do it better than anybody you'd put there."],
                  "any": ["You know what? I can live with that. Tell me exactly what you need from me."]},
        "mixed": {"any": ["I can do it for now. Don't turn it into permanent without asking me.",
                          "Maybe. Show me it's a real thing and not a way to bury me."]},
        "sours": {"young": ["That's a nice way to say less. No."],
                  "any": ["A 'different role.' You mean the bench. Come on."]},
    },
    "give_look": {
        "lands": {"young": ["That's all I'm asking for. Just let me play through a mistake or two."],
                  "any": ["That's all I wanted. A real shot. I'll make the most of it."]},
        "mixed": {"any": ["A look. Alright. I've waited on looks before, but alright.",
                          "I'll take it. I'll be watching the minutes, though."]},
        "sours": {"any": ["A 'look.' I've heard 'we'll see' before."]},
    },
    "earn_it": {
        "lands": {"pro": ["Fair. I'll go earn it."], "any": ["Alright. If that's the deal, I'll go earn it."]},
        "mixed": {"any": ["Earn it. Sure. I just want to know who's keeping score."]},
        "sours": {"young": ["I've been earning it. Check the tape."],
                  "any": ["I've been earning it every day. Nobody's watching."]},
    },
    "firm_no": {
        "lands": {"pro": ["Okay. That's an answer. I'll live with it."], "any": ["Alright. I asked, you said no. I'll deal."]},
        "mixed": {"any": ["Alright. I won't forget that you said it plainly."]},
        "sours": {"blunt": ["That's all you've got? Then this conversation isn't over, it's just paused."],
                  "any": ["Just no? No reason, no plan? Okay."]},
    },
    "revisit": {
        "lands": {"any": ["Alright. Until {date}, then. I'll hold you to it.", "Okay. I can wait that long. Come find me on {date}."]},
        "mixed": {"any": ["Fine. I'll wait. But I'm going to ask again on {date}."]},
        "sours": {"any": ["Later. It's always later.", "{date}. And if nothing changes, I'm not going to be this polite."]},
    },
    "shop": {
        "lands": {"pro": ["I'd rather play somewhere I'm wanted than sit somewhere I'm not. Thank you for being straight with me."],
                  "any": ["That works for me. I'll keep working while you see what's out there."]},
        "mixed": {"any": ["I'm not asking out. But I'll listen."]},
        "sours": {"any": ["So I'm available now? Good to know how this works.", "You're shopping me? After everything? Wow."]},
    },
    "back_coach": {
        "lands": {"pro": ["Alright. I'll talk to {coach}. I won't promise it'll be a pretty talk."], "any": ["Okay. I'll go talk to him."]},
        "mixed": {"any": ["Fine. {coach} is the boss. Doesn't mean he's right."]},
        "sours": {"any": ["You're backing him over me. Noted."]},
    },
    "rebuilding": {
        "lands": {"pro": ["I appreciate you telling me. Not thrilled, but I'd rather know."], "any": ["Okay. Thanks for being honest."]},
        "mixed": {"any": ["A rebuild. Right. I don't have all the time in the world."]},
        "sours": {"any": ["So we're not trying. Got it."]},
    },
    "not_now": {
        "lands": {"any": ["Okay. Just don't make me wait forever."]},
        "mixed": {"any": ["Not now. When, then?"]},
        "sours": {"any": ["'Not now.' I've heard that. Let's see how it plays out."]},
    },
}
PROMISE_REPLIES: dict[str, dict[str, list[str]]] = {
    "minutes": {"trust": ["Alright. {minutes}? I'll hold you to it.", "{minutes} a night. Good. That's all I wanted."],
                "doubt": ["You've said things like that before. I'll believe it when I see the numbers."]},
    "starter": {"trust": ["Starting. Okay. That's all I needed to hear.", "I'll be ready for the opening tip."],
                "doubt": ["I've heard 'you'll start' before. We'll see."]},
    "give_look": {"trust": ["That's a real shot. I'll take it."], "doubt": ["A shot. Let's see if it's a real one."]},
    "talks_by": {"trust": ["Good. I'll tell my agent to expect your call by {date}."],
                 "doubt": ["By {date}. My agent will be calling, just so you know."]},
    "help": {"trust": ["That's what I wanted to hear. Just make it somebody who helps."],
             "doubt": ["Help by the deadline. We'll see who shows up."]},
    "coach_review": {"trust": ["That's all I'm asking."], "doubt": ["Look into it. Okay. I'll be watching."]},
    "shop": {"trust": ["Thank you. I'd rather it be on the table than in my head."], "doubt": ["Okay. We'll see if you really do it."]},
    "agree": {"trust": ["Thank you. I'll keep my mouth shut and play until then.", "That's all I wanted. I won't make it hard."],
              "doubt": ["I'll believe it when I'm on a plane. But thank you."]},
    "down": {"trust": ["I'll give you the time. Don't waste it."], "doubt": ["I've heard promises. I'll give you the time anyway."]},
}
REFUSE_REPLIES = {
    "professional": ["Understood. I'll do my job. That doesn't mean I'm happy."],
    "ordinary": ["Okay. Then you'll hear me say it out loud."],
    "difficult": ["Then you'll get what you get from me."],
}


def reply(approach: str, reaction: str, facts: Mapping[str, Any], month: str) -> str:
    bank = (REPLIES.get(approach) or {}).get(reaction) or {}
    options = bank.get(flavor(facts)) or bank.get("any") or ["Okay."]
    return fill(_pick(options, facts.get("pid"), approach, reaction, month), facts)


def promise_reply(kind: str, doubt: bool, facts: Mapping[str, Any], month: str) -> str:
    bank = PROMISE_REPLIES.get(kind) or PROMISE_REPLIES["minutes"]
    return fill(_pick(bank["doubt" if doubt else "trust"], facts.get("pid"), kind, month), facts)


def refuse_reply(ego: str, facts: Mapping[str, Any], month: str) -> str:
    return fill(_pick(REFUSE_REPLIES.get(ego) or REFUSE_REPLIES["ordinary"], facts.get("pid"), "refuse", month), facts)


# --------------------------------------------------------------------------------- "what else is bothering you"
WHATS_WRONG_NONE = {
    "role": ["Nothing else. It's the minutes. I know how that sounds.", "It's just the role. Everything else is fine."],
    "coach": ["It's {coach}. That's all of it.", "Nothing hiding behind it. I just can't read him."],
    "contract": ["It's the contract. Nobody's done anything to me.", "It's business. No grudge."],
    "direction": ["Honestly? I'm tired of losing. That's it.", "It's the wins. Everything else I can live with."],
}
WHATS_WRONG_HURT = [
    "If I'm honest, it's not really about the minutes. It's {text}. I haven't gotten over that.",
    "You asked. It's {text}. I've been carrying it around for weeks.",
    "Part of it is the minutes. The other part is {text}.",
]
WHATS_WRONG_MONEY = ["Money's part of it. I've watched guys with less get more.", "My agent keeps telling me I'm underpaid. I try not to listen."]


def whats_wrong(facts: Mapping[str, Any], concern: str, hurt_text: str | None, month: str) -> str:
    if hurt_text:
        return fill(_pick(WHATS_WRONG_HURT, facts.get("pid"), "ww", month), {**facts, "text": hurt_text})
    options = WHATS_WRONG_NONE.get(concern) or WHATS_WRONG_NONE["role"]
    return fill(_pick(options, facts.get("pid"), "wwn", month), facts)


# ------------------------------------------------------------------------------------ grievances (a hurt, no complaint)
GRIEVANCE_OPEN = {
    "friend": ["{about} and I came up together. I'm not going to act like that's nothing.",
               "You moved my guy. I know it's a business. It still hurts."],
    "cornerstone": ["{about} was this team. You moved him. I'm trying to work out what that says about the rest of us.",
                    "I keep thinking about {about}. If he's not safe, who is?"],
    "long_server": ["{about} gave {about_seasons} years to this place, and that's how it ends. Doesn't sit right.",
                    "I'm not going to pretend I understand moving {about}."],
    "flip": ["{about} signs here and he's gone in {days} days. So what's a deal with this team worth?",
             "{about} gets a new deal and then gets moved. Some of us have been paying attention."],
    "title": ["We won together, and you broke it up. Maybe it was right. I'd like to hear why.",
              "That group was special. You didn't have to touch it."],
    "glue": ["{about} held this room together. It's quieter now. Not in a good way.",
             "The room feels different without {about}."],
    "cheap": ["We're winning and we cut talent. Help me understand that.",
              "I thought we were in this to win. Then you do that."],
}
GRIEVANCE_REPLIES = {
    "explain_move": {
        "lands": {"any": ["Okay. That makes sense. I wish it didn't, but it does.", "Alright. I hear the reasoning. Thanks for taking the time."]},
        "mixed": {"any": ["I get the logic. Doesn't mean I like it."]},
        "sours": {"any": ["That sounds like a press release. Come on.", "You're explaining the trade. I'm talking about the person."]},
    },
    "acknowledge": {
        "lands": {"any": ["Thanks. That's all I needed. I'll be fine.", "I appreciate you saying that. It means something."]},
        "mixed": {"any": ["Okay. Thanks for not pretending."]},
        "sours": {"any": ["Easy to say now."]},
    },
    "move_on": {
        "lands": {"pro": ["You're right. It's done. I'll get back to work."], "any": ["Yeah. It's done. Let's go win."]},
        "mixed": {"any": ["Easy for you to say. But okay."]},
        "sours": {"any": ["Move on. Sure. That's what you'd say.", "That's it? 'Move on'?"]},
    },
}


def grievance_opening(facts: Mapping[str, Any], entry: Mapping[str, Any], month: str) -> str:
    options = GRIEVANCE_OPEN.get(entry.get("kind")) or GRIEVANCE_OPEN["glue"]
    return fill(_pick(options, facts.get("pid"), "gv", entry.get("id"), month),
                {**facts, "about": entry.get("about_name") or "he", "days": entry.get("days") or "a few"})


def grievance_reply(approach: str, reaction: str, facts: Mapping[str, Any], month: str) -> str:
    bank = GRIEVANCE_REPLIES[approach][reaction]
    options = bank.get(flavor(facts)) or bank.get("any")
    return fill(_pick(options, facts.get("pid"), approach, reaction, month), facts)


def due_line(facts: Mapping[str, Any], month: str) -> str:
    return fill(_pick(["You said we'd come back to this. It's {date}. Where do we stand?",
                       "It's been a while. You asked me to wait. I waited.",
                       "Time's up on 'give it a month.' Anything change?"], facts.get("pid"), "due", month), facts)


def never_mind_line(facts: Mapping[str, Any], month: str) -> str:
    return fill(_pick(["Never mind. Things worked out. Thanks for the time.", "We're good. I don't need to talk about it anymore."],
                      facts.get("pid"), "nm", month), facts)
