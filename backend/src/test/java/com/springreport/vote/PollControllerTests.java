package com.springreport.vote;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:vote_test;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.sql.init.mode=always"
})
@AutoConfigureMockMvc
class PollControllerTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void resetPoll() throws Exception {
        mockMvc.perform(post("/api/reset")).andExpect(status().isOk());
    }

    @Test
    void healthEndpointReturnsOk() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"));
    }

    @Test
    void pollReturnsSeededOptions() throws Exception {
        mockMvc.perform(get("/api/poll"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.question").value("过去一年，AI 对你来说更像什么？"))
                .andExpect(jsonPath("$.totalClicks").value(0))
                .andExpect(jsonPath("$.options.length()").value(4))
                .andExpect(jsonPath("$.options[0].id").value("a"))
                .andExpect(jsonPath("$.options[0].prefix").value("A"))
                .andExpect(jsonPath("$.options[0].label").value("玩具"))
                .andExpect(jsonPath("$.options[0].votes").value(0))
                .andExpect(jsonPath("$.options[3].shortLabel").value("AI 团队"));
    }

    @Test
    void voteIncrementsOptionAndPersistsToDatabase() throws Exception {
        mockMvc.perform(post("/api/vote")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":\"b\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalClicks").value(1))
                .andExpect(jsonPath("$.options[1].votes").value(1));

        mockMvc.perform(post("/api/vote")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":\"b\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalClicks").value(2))
                .andExpect(jsonPath("$.options[1].votes").value(2));

        mockMvc.perform(post("/api/vote")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":\"d\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalClicks").value(3))
                .andExpect(jsonPath("$.options[3].votes").value(1));

        Integer votes = jdbcTemplate.queryForObject("SELECT votes FROM vote_option WHERE id = ?", Integer.class, "b");
        assertThat(votes).isEqualTo(2);
        Integer metaCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM poll_meta", Integer.class);
        assertThat(metaCount).isGreaterThanOrEqualTo(3);
    }

    @Test
    void voteRejectsInvalidInput() throws Exception {
        mockMvc.perform(post("/api/vote")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":\"z\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_OPTION"));

        mockMvc.perform(post("/api/vote")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("MISSING_OPTION"));

        mockMvc.perform(post("/api/vote")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{bad json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_JSON"));

        mockMvc.perform(get("/api/output"))
                .andExpect(status().isNotFound());
    }

    @Test
    void resetClearsVotesAndBumpsRevision() throws Exception {
        mockMvc.perform(post("/api/vote")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":\"a\"}"))
                .andExpect(status().isOk());
        long revisionAfterVote = jdbcTemplate.queryForObject("SELECT CAST(meta_value AS BIGINT) FROM poll_meta WHERE meta_key = 'revision'", Long.class);

        mockMvc.perform(post("/api/reset"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalClicks").value(0))
                .andExpect(jsonPath("$.options[0].votes").value(0));

        long revisionAfterReset = jdbcTemplate.queryForObject("SELECT CAST(meta_value AS BIGINT) FROM poll_meta WHERE meta_key = 'revision'", Long.class);
        assertThat(revisionAfterReset).isEqualTo(revisionAfterVote + 1);
    }
}
