package com.springreport.usherdemo.service;

import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.springreport.usherdemo.dao.User;
import com.springreport.usherdemo.mapper.UserMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserMapper userMapper;

    @InjectMocks
    private AuthService authService;

    private User newUser(String username, String password) {
        User user = new User();
        user.setId(1);
        user.setUsername(username);
        user.setPassword(password);
        return user;
    }

    @Test
    void authenticateReturnsUserWhenPasswordMatchesAndUsesExactQuery() {
        User user = newUser("admin", "secret");
        when(userMapper.selectList(any())).thenReturn(Collections.singletonList(user));

        User result = authService.authenticate("admin", "secret");

        assertSame(user, result);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Wrapper<User>> captor = ArgumentCaptor.forClass(Wrapper.class);
        verify(userMapper).selectList(captor.capture());
        Wrapper<User> wrapper = captor.getValue();
        assertTrue(wrapper instanceof QueryWrapper);
        @SuppressWarnings("unchecked")
        QueryWrapper<User> queryWrapper = (QueryWrapper<User>) wrapper;
        String sqlSegment = queryWrapper.getSqlSegment();
        assertTrue(sqlSegment.contains("username"));
        assertTrue(sqlSegment.contains("="));
        assertFalse(sqlSegment.toUpperCase().contains("LIKE"));
        assertTrue(queryWrapper.getParamNameValuePairs().containsValue("admin"));
    }

    @Test
    void authenticateReturnsNullWhenUserNotFound() {
        when(userMapper.selectList(any())).thenReturn(Collections.<User>emptyList());

        assertNull(authService.authenticate("nobody", "secret"));
    }

    @Test
    void authenticateReturnsNullWhenQueryReturnsNull() {
        when(userMapper.selectList(any())).thenReturn(null);

        assertNull(authService.authenticate("nobody", "secret"));
    }

    @Test
    void authenticateReturnsNullWhenPasswordWrong() {
        when(userMapper.selectList(any())).thenReturn(Collections.singletonList(newUser("admin", "secret")));

        assertNull(authService.authenticate("admin", "wrong"));
    }

    @Test
    void authenticateReturnsNullWhenPasswordCaseDiffers() {
        when(userMapper.selectList(any())).thenReturn(Collections.singletonList(newUser("admin", "Secret")));

        assertNull(authService.authenticate("admin", "secret"));
    }

    @Test
    void authenticateReturnsNullWhenStoredPasswordIsNull() {
        when(userMapper.selectList(any())).thenReturn(Collections.singletonList(newUser("admin", null)));

        assertNull(authService.authenticate("admin", "secret"));
    }

    @Test
    void authenticateReturnsNullWhenDuplicateUsernames() {
        List<User> users = Arrays.asList(newUser("admin", "secret"), newUser("admin", "secret"));
        when(userMapper.selectList(any())).thenReturn(users);

        assertNull(authService.authenticate("admin", "secret"));
    }

    @Test
    void authenticatePropagatesMapperException() {
        when(userMapper.selectList(any())).thenThrow(new RuntimeException("database unavailable"));

        RuntimeException ex = assertThrows(RuntimeException.class,
                () -> authService.authenticate("admin", "secret"));
        assertEquals("database unavailable", ex.getMessage());
    }
}
