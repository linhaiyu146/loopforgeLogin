package com.springreport.vote.mapper;

import com.springreport.vote.model.PollOption;
import org.apache.ibatis.annotations.Param;

import java.util.List;

public interface PollMapper {

    List<PollOption> findAll();

    PollOption findById(@Param("id") String id);

    int insertOption(PollOption option);

    int incrementVote(@Param("id") String id);

    int resetVotes();

    String getMeta(@Param("key") String key);

    int insertMeta(@Param("key") String key, @Param("value") String value);

    int updateMeta(@Param("key") String key, @Param("value") String value);
}
