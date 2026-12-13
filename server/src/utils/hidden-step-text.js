// What the model wrote before a step the user can't see (saving a note, a thought, a plan tick) stays in the answer.
//
// The answer that is saved, and that replaces the streamed text on the screen when the reply ends, is the text of the
// model's LAST round. Text written before a step is working talk ("let me open the file") and goes when the answer
// comes. But a hidden step shows nothing on the screen, so to the user the text before it and the text after it are
// one answer. Until 2026-12-06 the part before was thrown away: Claude Opus wrote the owner a full card of his marks,
// then quietly saved a note, then wrote only the follow-up questions, and the card vanished from the screen while he
// was reading it ("he drew one card, before I read it fully it got cleared"), so he had to ask again.
//
// wrote(token)            every piece of answer text as it streams
// stepStarts({ hidden })  a step starts: text before a hidden step is kept, text before a step the user sees is
//                         working talk (and so is anything kept before it)
// answer(last)            the answer to save and show: the kept text, then the last round's

export function hiddenStepText() {
    let sinceStep = "";
    let kept = "";
    // Everything written this turn, with a paragraph break at each step (for a turn that ends without a last round)
    let all = "";
    let anyHidden = false;
    const join = (a, b) => (!a.trim() ? b : !b.trim() ? a : /\n\s*$/.test(a) ? a + b : `${a}\n\n${b}`);
    return {
        wrote(token) { sinceStep += typeof token === "string" ? token : ""; },
        stepStarts({ hidden = false } = {}) {
            kept = hidden ? join(kept, sinceStep) : "";
            all = join(all, sinceStep);
            if (hidden) anyHidden = true;
            sinceStep = "";
        },
        // The answer of the whole turn. last = the last round's text, shown = everything streamed to the screen.
        finish(last, shown) {
            if (last === '[RATE_LIMITED]') return last;
            const onScreen = typeof shown === "string" ? shown.trim() : "";
            // The model ended without a last round: everything on the user's screen is the answer (also the text
            // before a step the user saw: nothing came after it to replace it). It already holds the kept text, so
            // the kept text is never put in front of it (that doubled the answer after two memory saves).
            if (!last && onScreen) return anyHidden ? join(all, sinceStep).trim() : onScreen;
            return answerOf(last);
        },
        answer(last) { return answerOf(last); },
    };
    function answerOf(last) {
            const before = kept.trim();
            if (!before) return last;
            const text = typeof last === "string" ? last : "";
            // (already in it: a loop that itself returned everything it wrote)
            if (text.includes(before)) return last;
            return join(kept, text).trim();
    }
}

export function wrapDesktopMemory(handlers, keeper) {
    for (const name of ['save_memory', 'read_memory', 'search_memory', 'delete_memory']) {
        handlers[name] = asHiddenStep(keeper, handlers[name]);
    }
}

export function recordChatStep(keeper, name, args, silent, context) {
    if (context?.fromHelper === true) return;
    const quiet = name === 'create_skill' && (args?.quiet === true || args?.quiet === 'true');
    keeper.stepStarts({ hidden: silent || quiet });
}

// A tool handler that runs as a hidden step of the main AI: it tells the keeper a hidden step started, then runs.
// For handlers set outside showStep (the desktop app's save_memory, read_memory...): without it the text written
// before a desktop memory save was dropped from the answer (owner, 2026-12-13). A helper's call ({ fromHelper: true })
// is not part of the main AI's answer, so it is left alone.
export function asHiddenStep(keeper, handler) {
    return (args, ...rest) => {
        if (rest[0]?.fromHelper !== true) keeper.stepStarts({ hidden: true });
        return handler(args, ...rest);
    };
}
