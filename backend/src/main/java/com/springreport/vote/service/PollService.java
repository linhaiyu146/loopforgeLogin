package com.springreport.vote.service;

import com.springreport.vote.exception.ApiException;
import com.springreport.vote.mapper.PollMapper;
import com.springreport.vote.model.PollOption;
import com.springreport.vote.model.PollState;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.List;

@Service
public class PollService {

    public static final String QUESTION = "过去一年，AI 对你来说更像什么？";

    private static final List<PollOption> SEED_OPTIONS = List.of(
            new PollOption("a", "A", "玩具", "玩具", 0, 0),
            new PollOption("b", "B", "工具", "工具", 0, 1),
            new PollOption("c", "C", "同事", "同事", 0, 2),
            new PollOption("d", "D", "我已经有一个 AI 团队", "AI 团队", 0, 3)
    );

    private final PollMapper pollMapper;
    private final PollEventBroadcaster broadcaster;

    public PollService(PollMapper pollMapper, PollEventBroadcaster broadcaster) {
        this.pollMapper = pollMapper;
        this.broadcaster = broadcaster;
    }

    public synchronized void initializeData() {
        seedMeta("question", QUESTION);
        seedMeta("revision", "0");
        seedMeta("updated_at", Instant.now().toString());
        for (PollOption option : SEED_OPTIONS) {
            if (pollMapper.findById(option.getId()) == null) {
                pollMapper.insertOption(option);
            }
        }
    }

    private void seedMeta(String key, String value) {
        if (pollMapper.getMeta(key) == null) {
            pollMapper.insertMeta(key, value);
        }
    }

    public PollState getState() {
        List<PollOption> options = pollMapper.findAll();
        int totalClicks = options.stream().mapToInt(PollOption::getVotes).sum();
        long revision = parseLong(pollMapper.getMeta("revision"));
        String updatedAt = readMeta("updated_at", Instant.now().toString());
        String question = readMeta("question", QUESTION);
        return new PollState(question, options, totalClicks, revision, updatedAt);
    }

    @Transactional
    public synchronized PollState vote(String optionId) {
        if (!StringUtils.hasText(optionId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING_OPTION", "缺少 optionId 参数");
        }
        String normalizedId = optionId.trim();
        if (pollMapper.findById(normalizedId) == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_OPTION", "无效的选项：" + normalizedId);
        }

        pollMapper.incrementVote(normalizedId);
        bumpRevisionAndUpdatedAt();
        PollState state = getState();
        broadcaster.publish(state);
        return state;
    }

    @Transactional
    public synchronized PollState reset() {
        pollMapper.resetVotes();
        bumpRevisionAndUpdatedAt();
        PollState state = getState();
        broadcaster.publish(state);
        return state;
    }

    private void bumpRevisionAndUpdatedAt() {
        long nextRevision = parseLong(pollMapper.getMeta("revision")) + 1;
        pollMapper.updateMeta("revision", String.valueOf(nextRevision));
        pollMapper.updateMeta("updated_at", Instant.now().toString());
    }

    private String readMeta(String key, String fallback) {
        String value = pollMapper.getMeta(key);
        return StringUtils.hasText(value) ? value : fallback;
    }

    private long parseLong(String value) {
        try {
            return value == null ? 0L : Long.parseLong(value.trim());
        } catch (NumberFormatException exception) {
            return 0L;
        }
    }
}
