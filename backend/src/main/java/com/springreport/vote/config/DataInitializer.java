package com.springreport.vote.config;

import com.springreport.vote.service.PollService;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class DataInitializer implements ApplicationRunner {

    private final PollService pollService;

    public DataInitializer(PollService pollService) {
        this.pollService = pollService;
    }

    @Override
    public void run(ApplicationArguments args) {
        pollService.initializeData();
    }
}
