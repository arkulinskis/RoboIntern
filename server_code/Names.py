"""Made-up display names. Nobody types a name that strangers or classmates can read: they pick one of these.

    suggest(taken, k=6)   a few free names, e.g. "Quiet Otter"
    valid(name)           True only for a name built from these two lists
"""
import random

FIRST = ("Amber Brave Calm Clever Copper Curious Dapper Early Fearless Gentle Golden Happy Honest Humble Icy Jolly Keen Kind Lively "
         "Lucky Mellow Merry Midnight Misty Nimble Patient Polite Quick Quiet Rapid Ruby Rustic Sandy Silver Sleepy Snowy Steady Sunny "
         "Swift Tidy Velvet Violet Warm Wild Wise Witty").split()
SECOND = ("Badger Beaver Bison Bumblebee Camel Capybara Crane Cricket Dolphin Dragonfly Falcon Ferret Finch Firefly Fox Gecko Hamster Hare "
          "Hedgehog Heron Ibis Kingfisher Koala Lemur Lizard Lynx Magpie Marmot Moth Narwhal Newt Octopus Osprey Otter Owl Panda Pelican "
          "Penguin Puffin Quokka Raven Robin Salmon Seal Sparrow Squirrel Starling Stork Swan Tapir Toucan Turtle Walrus Wombat Wren Yak").split()


def suggest(taken=(), k=6):
    taken, out = set(taken), []
    for _ in range(400):
        n = random.choice(FIRST) + " " + random.choice(SECOND)
        if n not in taken and n not in out:
            out.append(n)
        if len(out) == k:
            break
    return out


def valid(name):
    parts = str(name or "").split(" ")
    return len(parts) == 2 and parts[0] in FIRST and parts[1] in SECOND
