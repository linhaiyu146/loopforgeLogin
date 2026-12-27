package com.springreport.usherdemo.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.springreport.usherdemo.dao.User;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface UserMapper extends BaseMapper<User> {
}
