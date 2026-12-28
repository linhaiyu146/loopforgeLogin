package com.springreport.vote.model;

import com.fasterxml.jackson.annotation.JsonIgnore;

public class PollOption {

    private String id;
    private String prefix;
    private String label;
    private String shortLabel;
    private int votes;
    @JsonIgnore
    private int sortOrder;

    public PollOption() {
    }

    public PollOption(String id, String prefix, String label, String shortLabel, int votes, int sortOrder) {
        this.id = id;
        this.prefix = prefix;
        this.label = label;
        this.shortLabel = shortLabel;
        this.votes = votes;
        this.sortOrder = sortOrder;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getPrefix() {
        return prefix;
    }

    public void setPrefix(String prefix) {
        this.prefix = prefix;
    }

    public String getLabel() {
        return label;
    }

    public void setLabel(String label) {
        this.label = label;
    }

    public String getShortLabel() {
        return shortLabel;
    }

    public void setShortLabel(String shortLabel) {
        this.shortLabel = shortLabel;
    }

    public int getVotes() {
        return votes;
    }

    public void setVotes(int votes) {
        this.votes = votes;
    }

    @JsonIgnore
    public int getSortOrder() {
        return sortOrder;
    }

    @JsonIgnore
    public void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }
}
