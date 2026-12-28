package com.springreport.vote.controller;

import com.springreport.vote.model.PollState;
import com.springreport.vote.model.VoteRequest;
import com.springreport.vote.service.PollEventBroadcaster;
import com.springreport.vote.service.PollService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class PollController {

    private final PollService pollService;
    private final PollEventBroadcaster broadcaster;

    public PollController(PollService pollService, PollEventBroadcaster broadcaster) {
        this.pollService = pollService;
        this.broadcaster = broadcaster;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "ok");
        body.put("service", "vote-backend");
        body.put("time", Instant.now().toString());
        return body;
    }

    @GetMapping("/poll")
    public PollState poll() {
        return pollService.getState();
    }

    @PostMapping("/vote")
    public PollState vote(@RequestBody(required = false) VoteRequest request) {
        return pollService.vote(request == null ? null : request.optionId());
    }

    @PostMapping("/reset")
    public PollState reset() {
        return pollService.reset();
    }

    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events() {
        return broadcaster.subscribe(pollService.getState());
    }
}
