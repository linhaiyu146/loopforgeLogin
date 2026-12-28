package com.springreport.vote.model;

import java.util.List;

public record PollState(
        String question,
        List<PollOption> options,
        int totalClicks,
        long revision,
        String updatedAt
) {
}
