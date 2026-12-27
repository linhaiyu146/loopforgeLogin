package com.springreport.usherdemo.controller;

import com.springreport.usherdemo.dao.User;
import com.springreport.usherdemo.mapper.UserMapper;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.annotation.Resource;
import java.util.ArrayList;
import java.util.List;

@RestController
public class UserController {

    @Resource
    private UserMapper userMapper;


    @GetMapping("/get")
    //@Operation(summary = "获得通服收入完成情况")
    public List<User> UserController() {
        List<User> users = userMapper.selectList(null);
        return users;
    }

}
