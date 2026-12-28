package com.springreport.vote.service;

import com.springreport.vote.model.PollState;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

@Component
public class PollEventBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(PollEventBroadcaster.class);

    private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();

    public SseEmitter subscribe(PollState initialState) {
        SseEmitter emitter = new SseEmitter(0L);
        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> emitters.remove(emitter));
        emitter.onError(throwable -> emitters.remove(emitter));
        emitters.add(emitter);

        try {
            emitter.send(SseEmitter.event().name("poll").data(initialState, MediaType.APPLICATION_JSON));
        } catch (IOException exception) {
            emitters.remove(emitter);
            emitter.completeWithError(exception);
        }
        return emitter;
    }

    public void publish(PollState state) {
        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event().name("poll").data(state, MediaType.APPLICATION_JSON));
            } catch (Exception exception) {
                emitters.remove(emitter);
                try {
                    emitter.complete();
                } catch (Exception ignored) {
                    // 客户端已断开
                }
            }
        }
        log.debug("已向 {} 个客户端推送投票状态，revision={}", emitters.size(), state.revision());
    }
}
