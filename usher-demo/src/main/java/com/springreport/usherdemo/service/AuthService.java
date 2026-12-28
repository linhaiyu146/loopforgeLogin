package com.springreport.usherdemo.service;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.springreport.usherdemo.dao.User;
import com.springreport.usherdemo.mapper.UserMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * 登录认证服务：按 username 精确查询 sys_user 并做明文密码比对。
 */
@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserMapper userMapper;

    public AuthService(UserMapper userMapper) {
        this.userMapper = userMapper;
    }

    /**
     * 认证用户。用户不存在、密码错误、重复用户名、数据库密码为空均返回 null。
     * 查询异常不吞掉，由调用方统一处理。
     */
    public User authenticate(String username, String rawPassword) {
        QueryWrapper<User> wrapper = new QueryWrapper<User>();
        wrapper.eq("username", username);

        List<User> users = userMapper.selectList(wrapper);
        if (users == null || users.isEmpty()) {
            return null;
        }
        if (users.size() > 1) {
            log.warn("登录失败：sys_user 存在多个同名用户，username={}", username);
            return null;
        }

        User user = users.get(0);
        if (user == null) {
            return null;
        }
        String storedPassword = user.getPassword();
        if (storedPassword == null || !storedPassword.equals(rawPassword)) {
            return null;
        }
        return user;
    }
}
