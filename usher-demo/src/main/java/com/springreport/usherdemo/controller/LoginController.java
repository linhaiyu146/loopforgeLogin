package com.springreport.usherdemo.controller;

import com.springreport.usherdemo.common.ApiResponse;
import com.springreport.usherdemo.dao.User;
import com.springreport.usherdemo.dto.LoginRequest;
import com.springreport.usherdemo.dto.LoginUser;
import com.springreport.usherdemo.dto.LoginUserVO;
import com.springreport.usherdemo.service.AuthService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;

/**
 * 用户登录接口。
 */
@RestController
public class LoginController {

    private static final Logger log = LoggerFactory.getLogger(LoginController.class);

    private static final String SESSION_KEY = "loginUser";
    private static final String MSG_PARAM_EMPTY = "用户名和密码不能为空";
    private static final String MSG_BAD_REQUEST = "请求参数格式错误";
    private static final String MSG_INVALID_CREDENTIALS = "用户名或密码错误";
    private static final String MSG_SERVER_ERROR = "系统异常，请稍后重试";

    private final AuthService authService;

    public LoginController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping(value = "/login",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<?>> login(
            @RequestBody(required = false) LoginRequest request,
            HttpServletRequest httpRequest) {
        if (request == null) {
            return error(HttpStatus.BAD_REQUEST, MSG_BAD_REQUEST);
        }

        String username = request.getUsername() == null ? null : request.getUsername().trim();
        String password = request.getPassword();
        if (username == null || username.isEmpty() || password == null || password.trim().isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, MSG_PARAM_EMPTY);
        }

        User user = authService.authenticate(username, password);
        if (user == null) {
            return error(HttpStatus.UNAUTHORIZED, MSG_INVALID_CREDENTIALS);
        }

        httpRequest.getSession(true).setAttribute(SESSION_KEY, new LoginUser(user.getId(), user.getUsername()));

        LoginUserVO vo = new LoginUserVO(user.getId(), user.getUsername(), user.getEmail(), user.getPhoneNum());
        return ResponseEntity.ok(ApiResponse.success(vo));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<?>> handleUnreadable() {
        return error(HttpStatus.BAD_REQUEST, MSG_BAD_REQUEST);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<?>> handleException(Exception ex) {
        log.error("登录接口处理异常", ex);
        return error(HttpStatus.INTERNAL_SERVER_ERROR, MSG_SERVER_ERROR);
    }

    private ResponseEntity<ApiResponse<?>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(ApiResponse.error(status.value(), message));
    }
}
